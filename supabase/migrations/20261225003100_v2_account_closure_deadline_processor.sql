-- Daily processing of account closure deadlines, weekly reminders and governance holds.
-- Accounts remain active during the 30-day notice period. At the deadline,
-- closure completes only when every affected verified organization retains two
-- distinct active application managers. Otherwise the account enters veille
-- and a narrowly scoped governance recovery case is opened.

begin;

create table public.organization_governance_recovery_cases (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  closure_request_id uuid not null references public.account_closure_requests(id) on delete restrict,
  affected_account_id uuid not null references public.user_accounts(id) on delete restrict,
  status text not null default 'open',
  opened_at timestamptz not null default pg_catalog.clock_timestamp(),
  resolved_at timestamptz,
  resolution_reference text,
  constraint organization_governance_recovery_cases_status_check
    check (status in ('open', 'resolved')),
  constraint organization_governance_recovery_cases_resolution_check
    check (
      (status = 'open' and resolved_at is null and resolution_reference is null)
      or (status = 'resolved' and resolved_at is not null)
    ),
  constraint organization_governance_recovery_cases_reference_check
    check (resolution_reference is null or pg_catalog.char_length(resolution_reference) <= 500)
);

create unique index organization_governance_recovery_cases_one_open_per_account
  on public.organization_governance_recovery_cases(organization_id, affected_account_id)
  where status = 'open';
create index organization_governance_recovery_cases_request_idx
  on public.organization_governance_recovery_cases(closure_request_id, opened_at desc);

alter table public.organization_governance_recovery_cases enable row level security;
alter table public.organization_governance_recovery_cases force row level security;
revoke all on table public.organization_governance_recovery_cases
  from public, anon, authenticated, service_role;

create function app_private.organization_has_two_active_managers_excluding(
  p_organization_id uuid,
  p_excluded_account_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with eligible_managers as (
    select a.account_id
    from public.organization_office_assignments a
    join public.organization_memberships m
      on m.organization_id = a.organization_id
     and m.account_id = a.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = a.account_id
     and u.status = 'active'
    where a.organization_id = p_organization_id
      and a.account_id <> p_excluded_account_id
      and a.status = 'active'
      and a.assigned_on <= current_date
      and a.office_code in ('president', 'secretary', 'treasurer', 'it_manager')

    union

    select vp.account_id
    from public.organization_presidential_delegations d
    join public.organization_office_assignments vp
      on vp.id = d.vice_president_assignment_id
     and vp.organization_id = d.organization_id
     and vp.office_code = 'vice_president'
     and vp.status = 'active'
     and vp.assigned_on <= current_date
    join public.organization_memberships m
      on m.organization_id = vp.organization_id
     and m.account_id = vp.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = vp.account_id
     and u.status = 'active'
    where d.organization_id = p_organization_id
      and vp.account_id <> p_excluded_account_id
      and d.starts_at <= pg_catalog.statement_timestamp()
      and d.ends_at is null

    union

    select d.adjunct_account_id
    from public.organization_adjunct_delegations d
    join public.organization_adjunct_activations activation
      on activation.delegation_id = d.id
     and activation.starts_at <= pg_catalog.statement_timestamp()
     and activation.ends_at is null
    join public.organization_office_assignments titular
      on titular.id = d.titular_assignment_id
     and titular.organization_id = d.organization_id
     and titular.status = 'active'
     and titular.assigned_on <= current_date
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = d.adjunct_account_id
     and u.status = 'active'
    where d.organization_id = p_organization_id
      and d.adjunct_account_id <> p_excluded_account_id
      and d.status = 'active'
      and d.assigned_on <= current_date
  )
  select pg_catalog.count(distinct account_id) >= 2
  from eligible_managers;
$$;

revoke all on function app_private.organization_has_two_active_managers_excluding(uuid, uuid)
  from public, anon, authenticated, service_role;

-- The ordinary two-manager invariant remains in force. The only exception is
-- the single account-status transition to suspended when a matching, open
-- recovery case has already been created for that organization.
create or replace function app_private.enforce_two_active_organization_managers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_ids uuid[];
  v_organization_id uuid;
begin
  if tg_table_name = 'organizations' then
    v_organization_ids := array[new.id];

  elsif tg_table_name = 'user_accounts' then
    select pg_catalog.array_agg(distinct m.organization_id order by m.organization_id)
      into v_organization_ids
    from public.organization_memberships m
    where m.account_id = new.id
      and m.status = 'active';

  elsif tg_table_name = 'organization_adjunct_activations' then
    select pg_catalog.array_agg(distinct d.organization_id)
      into v_organization_ids
    from public.organization_adjunct_delegations d
    where d.id = new.delegation_id;

  else
    v_organization_ids := array[new.organization_id];
  end if;

  foreach v_organization_id in array coalesce(v_organization_ids, array[]::uuid[])
  loop
    if tg_table_name = 'user_accounts' then
      if new.status = 'suspended'
        and exists (
          select 1
          from public.organization_governance_recovery_cases c
          where c.organization_id = v_organization_id
            and c.affected_account_id = new.id
            and c.status = 'open'
        )
      then
        continue;
      end if;
    end if;

    perform app_private.assert_two_active_organization_managers(v_organization_id);
  end loop;

  return null;
end;
$$;

create function app_private.end_account_organization_memberships(
  p_account_id uuid,
  p_closure_request_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_membership record;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_effective_on date;
begin
  for v_membership in
    select m.id, m.organization_id, m.joined_on
    from public.organization_memberships m
    where m.account_id = p_account_id
      and m.status = 'active'
    order by m.organization_id
    for update
  loop
    v_effective_on := greatest(current_date, v_membership.joined_on);

    update public.organization_adjunct_activations activation
    set ends_at = greatest(v_now, activation.starts_at + interval '1 microsecond'),
        deactivated_by_account_id = p_account_id,
        deactivation_reason = 'Account closure completed after the notice period'
    where activation.ends_at is null
      and exists (
        select 1
        from public.organization_adjunct_delegations d
        left join public.organization_office_assignments titular
          on titular.id = d.titular_assignment_id
        where d.id = activation.delegation_id
          and d.organization_id = v_membership.organization_id
          and d.status = 'active'
          and (
            d.adjunct_account_id = p_account_id
            or (titular.account_id = p_account_id and titular.status = 'active')
          )
      );

    update public.organization_presidential_delegations d
    set ends_at = greatest(v_now, d.starts_at + interval '1 microsecond'),
        ended_by_account_id = p_account_id,
        end_reason = 'Account closure completed after the notice period'
    where d.organization_id = v_membership.organization_id
      and d.ends_at is null
      and (
        exists (
          select 1 from public.organization_office_assignments vp
          where vp.id = d.vice_president_assignment_id
            and vp.account_id = p_account_id
            and vp.status = 'active'
        )
        or exists (
          select 1 from public.organization_office_assignments president
          where president.organization_id = v_membership.organization_id
            and president.account_id = p_account_id
            and president.office_code = 'president'
            and president.status = 'active'
        )
      );

    update public.organization_adjunct_delegations d
    set status = 'ended',
        ended_on = greatest(v_effective_on, d.assigned_on),
        ended_by_account_id = p_account_id,
        end_reason = 'Account closure completed after the notice period'
    where d.organization_id = v_membership.organization_id
      and d.status = 'active'
      and (
        d.adjunct_account_id = p_account_id
        or exists (
          select 1 from public.organization_office_assignments titular
          where titular.id = d.titular_assignment_id
            and titular.account_id = p_account_id
            and titular.status = 'active'
        )
      );

    update public.organization_office_assignments a
    set status = 'ended',
        ended_on = greatest(v_effective_on, a.assigned_on),
        ended_by_account_id = p_account_id,
        end_reason = 'Account closure completed after the notice period'
    where a.organization_id = v_membership.organization_id
      and a.account_id = p_account_id
      and a.status = 'active';

    update public.organization_memberships
    set status = 'ended',
        ended_on = v_effective_on
    where id = v_membership.id;

    insert into public.organization_membership_events(
      membership_id, organization_id, account_id, event_type,
      effective_on, actor_account_id, source_kind, metadata
    ) values (
      v_membership.id, v_membership.organization_id, p_account_id,
      'membership_ended', v_effective_on, p_account_id, 'system',
      pg_catalog.jsonb_build_object(
        'reason', 'Personal account closure completed after the 30-day notice period',
        'closure_request_id', p_closure_request_id
      )
    );
  end loop;
end;
$$;

revoke all on function app_private.end_account_organization_memberships(uuid, uuid)
  from public, anon, authenticated, service_role;

create function app_private.process_account_closure_requests()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_request public.account_closure_requests%rowtype;
  v_org record;
  v_requires_recovery boolean;
begin
  -- Weekly reminders are sent to the account holder and current managers.
  for v_request in
    select r.*
    from public.account_closure_requests r
    where r.status = 'pending'
      and r.due_at > v_now
      and r.last_reminder_at <= v_now - interval '7 days'
    order by r.last_reminder_at
    for update skip locked
  loop
    insert into public.user_notifications(
      recipient_account_id, notification_type, title, body,
      resource_type, resource_id, metadata
    ) values (
      v_request.account_id,
      'account.closure_reminder',
      'Rappel : fermeture de compte en attente',
      'Votre demande de fermeture arrive à échéance dans le délai de préavis de 30 jours. Votre compte reste actif et vous pouvez encore annuler la demande.',
      'account_closure_request', v_request.id,
      pg_catalog.jsonb_build_object('due_at', v_request.due_at)
    );

    for v_org in
      select ro.organization_id, o.display_name
      from public.account_closure_request_organizations ro
      join public.organizations o on o.id = ro.organization_id
      where ro.request_id = v_request.id
    loop
      insert into public.user_notifications(
        recipient_account_id, notification_type, title, body,
        resource_type, resource_id, metadata
      )
      select recipients.account_id,
        'account.closure_reminder',
        'Rappel : continuité des responsabilités',
        'Le délai de 30 jours suivant la demande de fermeture d’un responsable approche de son échéance. Vérifiez que votre Organisation conserve deux responsables applicatifs distincts.',
        'account_closure_request', v_request.id,
        pg_catalog.jsonb_build_object('organization_id', v_org.organization_id,
          'organization_name', v_org.display_name, 'due_at', v_request.due_at)
      from app_private.organization_closure_notification_recipients(v_org.organization_id) recipients
      where recipients.account_id <> v_request.account_id;
    end loop;

    update public.account_closure_requests
    set last_reminder_at = v_now
    where id = v_request.id;
  end loop;

  -- Requests that reached their deadline are closed only if each affected
  -- verified organization retains two distinct active managers without them.
  for v_request in
    select r.*
    from public.account_closure_requests r
    where r.status = 'pending'
      and r.due_at <= v_now
    order by r.due_at
    for update skip locked
  loop
    v_requires_recovery := false;

    for v_org in
      select ro.organization_id, o.verification_status, o.display_name
      from public.account_closure_request_organizations ro
      join public.organizations o on o.id = ro.organization_id
      where ro.request_id = v_request.id
    loop
      if v_org.verification_status = 'verified'
        and not app_private.organization_has_two_active_managers_excluding(
          v_org.organization_id, v_request.account_id
        )
      then
        insert into public.organization_governance_recovery_cases(
          organization_id, closure_request_id, affected_account_id
        ) values (
          v_org.organization_id, v_request.id, v_request.account_id
        )
        on conflict (organization_id, affected_account_id) where status = 'open' do nothing;

        v_requires_recovery := true;
      end if;
    end loop;

    if v_requires_recovery then
      update public.user_accounts
      set status = 'suspended'
      where id = v_request.account_id
        and status = 'active';

      delete from auth.sessions where user_id = v_request.account_id;

      update public.account_closure_requests
      set status = 'suspended', completed_at = v_now
      where id = v_request.id;

      insert into public.user_notifications(
        recipient_account_id, notification_type, title, body,
        resource_type, resource_id, metadata
      ) values (
        v_request.account_id,
        'account.suspended_governance_recovery',
        'Votre compte est placé en veille',
        'Le délai de 30 jours est arrivé à son terme et la continuité de gouvernance d’au moins une Organisation doit encore être rétablie. Vos données et historiques sont conservés. Une réactivation personnelle sera possible après rétablissement de la gouvernance et vérification de votre identité.',
        'account_closure_request', v_request.id,
        pg_catalog.jsonb_build_object('due_at', v_request.due_at)
      );

      for v_org in
        select c.organization_id, o.display_name
        from public.organization_governance_recovery_cases c
        join public.organizations o on o.id = c.organization_id
        where c.closure_request_id = v_request.id
          and c.status = 'open'
      loop
        insert into public.user_notifications(
          recipient_account_id, notification_type, title, body,
          resource_type, resource_id, metadata
        )
        select recipients.account_id,
          'organization.governance_recovery_required',
          'Rétablissement de la gouvernance requis',
          'Un compte responsable est placé en veille. Votre Organisation ne dispose plus de deux responsables applicatifs distincts. Une procédure exceptionnelle de rétablissement doit être engagée.',
          'organization_governance_recovery_case',
          c.id,
          pg_catalog.jsonb_build_object('organization_id', v_org.organization_id,
            'organization_name', v_org.display_name)
        from public.organization_governance_recovery_cases c
        cross join lateral app_private.organization_closure_notification_recipients(v_org.organization_id) recipients
        where c.organization_id = v_org.organization_id
          and c.closure_request_id = v_request.id
          and recipients.account_id <> v_request.account_id;
      end loop;

      perform app_private.write_audit_event(
        v_request.account_id, 'account.suspended_governance_recovery',
        'account', v_request.account_id, 'success',
        pg_catalog.jsonb_build_object('request_id', v_request.id,
          'reason', 'verified organization governance recovery required'), null
      );
    else
      perform app_private.end_account_organization_memberships(
        v_request.account_id, v_request.id
      );

      update public.user_accounts
      set status = 'closed',
          closed_at = v_now
      where id = v_request.account_id
        and status = 'active';

      delete from auth.sessions where user_id = v_request.account_id;

      update public.account_closure_requests
      set status = 'completed', completed_at = v_now
      where id = v_request.id;

      insert into public.user_notifications(
        recipient_account_id, notification_type, title, body,
        resource_type, resource_id, metadata
      ) values (
        v_request.account_id,
        'account.closure_completed',
        'Fermeture de votre compte finalisée',
        'Le délai de 30 jours est arrivé à son terme et la continuité des responsabilités a été assurée. Votre compte est fermé. Les historiques des adhésions et responsabilités sont conservés.',
        'account_closure_request', v_request.id,
        pg_catalog.jsonb_build_object('completed_at', v_now)
      );

      for v_org in
        select ro.organization_id, o.display_name
        from public.account_closure_request_organizations ro
        join public.organizations o on o.id = ro.organization_id
        where ro.request_id = v_request.id
      loop
        insert into public.user_notifications(
          recipient_account_id, notification_type, title, body,
          resource_type, resource_id, metadata
        )
        select recipients.account_id,
          'account.closure_completed',
          'Départ d’un responsable confirmé',
          'La fermeture du compte du responsable a été finalisée après vérification de la continuité des responsabilités de votre Organisation.',
          'account_closure_request', v_request.id,
          pg_catalog.jsonb_build_object('organization_id', v_org.organization_id,
            'organization_name', v_org.display_name)
        from app_private.organization_closure_notification_recipients(v_org.organization_id) recipients
        where recipients.account_id <> v_request.account_id;
      end loop;

      perform app_private.write_audit_event(
        v_request.account_id, 'account.closure_completed',
        'account', v_request.account_id, 'success',
        pg_catalog.jsonb_build_object('request_id', v_request.id,
          'completed_at', v_now), null
      );
    end if;
  end loop;
end;
$$;

revoke all on function app_private.process_account_closure_requests()
  from public, anon, authenticated, service_role;

-- Supabase provides pg_cron for scheduled database work. The processor checks
-- weekly reminder intervals and due dates once per day; no browser visit is
-- required to trigger account lifecycle transitions.
create extension if not exists pg_cron;
select cron.schedule(
  'archery-manager-account-closure',
  '0 * * * *',
  $$select app_private.process_account_closure_requests();$$
);

comment on table public.organization_governance_recovery_cases is
  'Restricted central-recovery case opened when suspending an account would leave a verified organization below the two-distinct-manager invariant.';
comment on function app_private.process_account_closure_requests() is
  'Hourly scheduled processor for weekly in-app reminders and 30-day account closure deadlines. Suspends rather than closes an account if any affected verified organization still needs governance recovery.';

commit;
