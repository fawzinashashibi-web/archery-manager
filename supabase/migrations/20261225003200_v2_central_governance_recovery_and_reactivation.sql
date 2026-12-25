-- Central governance recovery: independent confirmations, central verification,
-- successor appointment and account-holder-only reactivation.

begin;

create table public.platform_administrators (
  account_id uuid primary key references public.user_accounts(id) on delete restrict,
  status text not null default 'active',
  granted_at timestamptz not null default pg_catalog.clock_timestamp(),
  granted_by_account_id uuid references public.user_accounts(id) on delete set null,
  constraint platform_administrators_status_check check (status in ('active', 'suspended'))
);

comment on table public.platform_administrators is
  'Restricted platform-level authority list. Initial administrators are provisioned only through the Supabase service role, never by ordinary application users.';

alter table public.platform_administrators enable row level security;
alter table public.platform_administrators force row level security;
revoke all on table public.platform_administrators from public, anon, authenticated;
grant select, insert, update on table public.platform_administrators to service_role;

create table public.organization_governance_recovery_confirmations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  case_id uuid not null references public.organization_governance_recovery_cases(id) on delete restrict,
  confirming_account_id uuid not null references public.user_accounts(id) on delete restrict,
  statutory_capacity text not null,
  source_reference text not null,
  submitted_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_governance_recovery_confirmations_capacity_check
    check (pg_catalog.char_length(pg_catalog.btrim(statutory_capacity)) between 2 and 120),
  constraint organization_governance_recovery_confirmations_reference_check
    check (pg_catalog.char_length(pg_catalog.btrim(source_reference)) between 3 and 500),
  constraint organization_governance_recovery_confirmations_unique_person
    unique (case_id, confirming_account_id)
);

create index organization_governance_recovery_confirmations_case_idx
  on public.organization_governance_recovery_confirmations(case_id, submitted_at);

alter table public.organization_governance_recovery_confirmations enable row level security;
alter table public.organization_governance_recovery_confirmations force row level security;
revoke all on table public.organization_governance_recovery_confirmations
  from public, anon, authenticated, service_role;

alter table public.account_closure_requests
  add column reactivated_at timestamptz;

alter table public.account_closure_requests
  drop constraint account_closure_requests_status_check,
  drop constraint account_closure_requests_lifecycle_check;

alter table public.account_closure_requests
  add constraint account_closure_requests_status_check
    check (status in ('pending', 'cancelled', 'completed', 'suspended', 'reactivated')),
  add constraint account_closure_requests_lifecycle_check
    check (
      (status = 'pending' and cancelled_at is null and completed_at is null and reactivated_at is null)
      or (status = 'cancelled' and cancelled_at is not null and completed_at is null and reactivated_at is null)
      or (status in ('completed', 'suspended') and completed_at is not null and cancelled_at is null and reactivated_at is null)
      or (status = 'reactivated' and completed_at is not null and cancelled_at is null and reactivated_at is not null)
    );

alter table public.organization_governance_recovery_cases
  add column resolved_by_account_id uuid references public.user_accounts(id) on delete restrict,
  add column successor_account_id uuid references public.user_accounts(id) on delete restrict,
  add column successor_responsibility_code text,
  add column successor_statutory_capacity text,
  add column second_manager_account_id uuid references public.user_accounts(id) on delete restrict,
  add column second_manager_responsibility_code text;

alter table public.organization_governance_recovery_cases
  drop constraint organization_governance_recovery_cases_resolution_check;

alter table public.organization_governance_recovery_cases
  add constraint organization_governance_recovery_cases_resolution_check
  check (
    (status = 'open'
      and resolved_at is null
      and resolution_reference is null
      and resolved_by_account_id is null
      and successor_account_id is null
      and successor_responsibility_code is null
      and successor_statutory_capacity is null
      and second_manager_account_id is null
      and second_manager_responsibility_code is null)
    or
    (status = 'resolved'
      and resolved_at is not null
      and resolution_reference is not null
      and resolved_by_account_id is not null
      and successor_account_id is not null
      and successor_responsibility_code in ('president', 'secretary', 'treasurer', 'it_manager')
      and successor_statutory_capacity is not null
      and ((second_manager_account_id is null and second_manager_responsibility_code is null)
        or (second_manager_account_id is not null
          and second_manager_responsibility_code in ('secretary', 'treasurer', 'it_manager')))
    )
  );

create function app_private.is_platform_administrator(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.platform_administrators p
    join public.user_accounts u on u.id = p.account_id
    where p.account_id = p_account_id
      and p.status = 'active'
      and u.status = 'active'
  );
$$;

revoke all on function app_private.is_platform_administrator(uuid)
  from public, anon, authenticated, service_role;

create function public.get_organization_governance_recovery_case(p_organization_id uuid)
returns table(
  case_id uuid,
  opened_at timestamptz,
  confirmations_count bigint,
  my_confirmation_submitted boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'An active organization member is required'
      using errcode = '42501';
  end if;

  return query
    select c.id, c.opened_at,
      (select pg_catalog.count(*) from public.organization_governance_recovery_confirmations x
       where x.case_id = c.id),
      exists(select 1 from public.organization_governance_recovery_confirmations x
       where x.case_id = c.id and x.confirming_account_id = v_actor)
    from public.organization_governance_recovery_cases c
    where c.organization_id = p_organization_id and c.status = 'open'
    order by c.opened_at desc;
end;
$$;

create function public.submit_organization_governance_recovery_confirmation(
  p_case_id uuid,
  p_statutory_capacity text,
  p_source_reference text,
  p_statutory_attestation boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_case public.organization_governance_recovery_cases%rowtype;
  v_confirmation_id uuid;
  v_confirmation_count integer;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_statutory_attestation is not true then
    raise exception 'The declarant must attest to their statutory authority and the accuracy of the supporting reference'
      using errcode = '42501';
  end if;

  if p_statutory_capacity is null
    or pg_catalog.char_length(pg_catalog.btrim(p_statutory_capacity)) not between 2 and 120
    or p_source_reference is null
    or pg_catalog.char_length(pg_catalog.btrim(p_source_reference)) not between 3 and 500
  then
    raise exception 'A statutory capacity and a supporting-document reference are required'
      using errcode = '22023';
  end if;

  select * into v_case
  from public.organization_governance_recovery_cases
  where id = p_case_id and status = 'open'
  for update;

  if not found then
    raise exception 'Open governance recovery case not found'
      using errcode = 'P0002';
  end if;

  if v_actor = v_case.affected_account_id then
    raise exception 'The suspended account holder cannot confirm their own recovery case'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = v_case.organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'Only an active member of the affected organization can submit an independent confirmation'
      using errcode = '42501';
  end if;

  insert into public.organization_governance_recovery_confirmations(
    case_id, confirming_account_id, statutory_capacity, source_reference
  ) values (
    p_case_id, v_actor, pg_catalog.btrim(p_statutory_capacity),
    pg_catalog.btrim(p_source_reference)
  )
  returning id into v_confirmation_id;

  select pg_catalog.count(*) into v_confirmation_count
  from public.organization_governance_recovery_confirmations
  where case_id = p_case_id;

  if v_confirmation_count = 2 then
    insert into public.user_notifications(
      recipient_account_id, notification_type, title, body,
      resource_type, resource_id, metadata
    )
    select p.account_id,
      'organization.governance_recovery_ready_for_review',
      'Dossier de gouvernance prêt pour vérification',
      'Deux confirmations indépendantes ont été reçues. Le dossier peut être examiné par l’autorité centrale, qui vérifiera les justificatifs et la désignation du successeur.',
      'organization_governance_recovery_case', p_case_id,
      pg_catalog.jsonb_build_object('organization_id', v_case.organization_id)
    from public.platform_administrators p
    join public.user_accounts u on u.id = p.account_id and u.status = 'active'
    where p.status = 'active';
  end if;

  perform app_private.write_audit_event(
    v_actor, 'organization.governance_recovery_confirmation_submitted',
    'organization', v_case.organization_id, 'success',
    pg_catalog.jsonb_build_object('case_id', p_case_id,
      'confirmation_id', v_confirmation_id,
      'confirmation_count', v_confirmation_count), null
  );

  return v_confirmation_id;
end;
$$;

create function public.get_platform_governance_recovery_cases()
returns table(
  case_id uuid,
  organization_id uuid,
  organization_name text,
  affected_account_id uuid,
  closure_request_id uuid,
  opened_at timestamptz,
  confirmations jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not app_private.is_platform_administrator(auth.uid()) then
    raise exception 'Platform administrator access required'
      using errcode = '42501';
  end if;

  return query
    select c.id, c.organization_id, o.display_name,
      c.affected_account_id, c.closure_request_id, c.opened_at,
      coalesce(
        pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'account_id', x.confirming_account_id,
            'statutory_capacity', x.statutory_capacity,
            'source_reference', x.source_reference,
            'submitted_at', x.submitted_at
          ) order by x.submitted_at
        ) filter (where x.id is not null),
        '[]'::jsonb
      )
    from public.organization_governance_recovery_cases c
    join public.organizations o on o.id = c.organization_id
    left join public.organization_governance_recovery_confirmations x
      on x.case_id = c.id
    where c.status = 'open'
    group by c.id, c.organization_id, o.display_name,
      c.affected_account_id, c.closure_request_id, c.opened_at
    order by c.opened_at;
end;
$$;

create function public.resolve_organization_governance_recovery_case(
  p_case_id uuid,
  p_successor_account_id uuid,
  p_successor_responsibility_code text,
  p_successor_statutory_capacity text,
  p_resolution_reference text,
  p_second_manager_account_id uuid default null,
  p_second_manager_responsibility_code text default null,
  p_documents_verified boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_case public.organization_governance_recovery_cases%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
  v_confirmation_count integer;
  v_second_manager_account_id uuid := p_second_manager_account_id;
  v_second_manager_role text := p_second_manager_responsibility_code;
  v_org_name text;
begin
  if v_actor is null or not app_private.is_platform_administrator(v_actor) then
    raise exception 'Platform administrator access required'
      using errcode = '42501';
  end if;

  if p_documents_verified is not true then
    raise exception 'The central authority must attest that the independent confirmations and supporting documents were verified'
      using errcode = '42501';
  end if;

  if p_successor_account_id is null
    or p_successor_responsibility_code is null
    or p_successor_responsibility_code not in ('president', 'secretary', 'treasurer', 'it_manager')
    or p_successor_statutory_capacity is null
    or pg_catalog.char_length(pg_catalog.btrim(p_successor_statutory_capacity)) not between 2 and 120
    or p_resolution_reference is null
    or pg_catalog.char_length(pg_catalog.btrim(p_resolution_reference)) not between 3 and 500
  then
    raise exception 'A successor, eligible application responsibility, statutory capacity and resolution reference are required'
      using errcode = '22023';
  end if;

  perform 1 from public.organizations
  where id = (select organization_id from public.organization_governance_recovery_cases where id = p_case_id)
  for update;

  select * into v_case
  from public.organization_governance_recovery_cases
  where id = p_case_id and status = 'open'
  for update;

  if not found then
    raise exception 'Open governance recovery case not found'
      using errcode = 'P0002';
  end if;

  select pg_catalog.count(distinct confirming_account_id)
    into v_confirmation_count
  from public.organization_governance_recovery_confirmations
  where case_id = p_case_id;

  if v_confirmation_count < 2 then
    raise exception 'Two independent statutory confirmations are required before central review can resolve the case'
      using errcode = '23514';
  end if;

  if not exists (
    select 1 from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = v_case.organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    where u.id = p_successor_account_id and u.status = 'active'
  ) then
    raise exception 'The successor must have an active personal account and membership in the organization'
      using errcode = '23514';
  end if;

  if p_successor_account_id = v_case.affected_account_id then
    raise exception 'The suspended account holder cannot be appointed as their own successor'
      using errcode = '23514';
  end if;

  -- Close the suspended account holder's application responsibilities and
  -- temporary powers in this organization before installing the successor.
  update public.organization_adjunct_activations activation
  set ends_at = greatest(v_now, activation.starts_at + interval '1 microsecond'),
      deactivated_by_account_id = v_actor,
      deactivation_reason = 'Central governance recovery after independent confirmations'
  where activation.ends_at is null
    and exists (
      select 1
      from public.organization_adjunct_delegations d
      left join public.organization_office_assignments titular
        on titular.id = d.titular_assignment_id
      where d.id = activation.delegation_id
        and d.organization_id = v_case.organization_id
        and d.status = 'active'
        and (
          d.adjunct_account_id = v_case.affected_account_id
          or (titular.account_id = v_case.affected_account_id and titular.status = 'active')
        )
    );

  update public.organization_presidential_delegations d
  set ends_at = greatest(v_now, d.starts_at + interval '1 microsecond'),
      ended_by_account_id = v_actor,
      end_reason = 'Central governance recovery after independent confirmations'
  where d.organization_id = v_case.organization_id
    and d.ends_at is null
    and (
      exists (
        select 1 from public.organization_office_assignments vp
        where vp.id = d.vice_president_assignment_id
          and vp.account_id = v_case.affected_account_id
          and vp.status = 'active'
      )
      or exists (
        select 1 from public.organization_office_assignments president
        where president.organization_id = v_case.organization_id
          and president.account_id = v_case.affected_account_id
          and president.office_code = 'president'
          and president.status = 'active'
      )
    );

  update public.organization_adjunct_delegations d
  set status = 'ended',
      ended_on = greatest(current_date, d.assigned_on),
      ended_by_account_id = v_actor,
      end_reason = 'Central governance recovery after independent confirmations'
  where d.organization_id = v_case.organization_id
    and d.status = 'active'
    and (
      d.adjunct_account_id = v_case.affected_account_id
      or exists (
        select 1 from public.organization_office_assignments titular
        where titular.id = d.titular_assignment_id
          and titular.account_id = v_case.affected_account_id
          and titular.status = 'active'
      )
    );

  update public.organization_office_assignments a
  set status = 'ended',
      ended_on = greatest(current_date, a.assigned_on),
      ended_by_account_id = v_actor,
      end_reason = 'Central governance recovery after independent confirmations'
  where a.organization_id = v_case.organization_id
    and a.account_id = v_case.affected_account_id
    and a.status = 'active';

  if exists (
    select 1 from public.organization_office_assignments a
    where a.organization_id = v_case.organization_id
      and a.office_code = p_successor_responsibility_code
      and a.status = 'active'
  ) then
    raise exception 'The selected application responsibility is already assigned to another active manager'
      using errcode = '23505';
  end if;

  insert into public.organization_office_assignments(
    organization_id, account_id, office_code, status,
    assigned_on, assigned_by_account_id
  ) values (
    v_case.organization_id, p_successor_account_id,
    p_successor_responsibility_code, 'active', current_date, v_actor
  );

  if not app_private.organization_has_two_active_managers(v_case.organization_id) then
    if v_second_manager_account_id is null
      or v_second_manager_role is null
      or v_second_manager_role not in ('secretary', 'treasurer', 'it_manager')
      or v_second_manager_account_id = p_successor_account_id
    then
      raise exception 'A second distinct active manager must be appointed to restore the two-manager rule'
        using errcode = '23514';
    end if;

    if not exists (
      select 1 from public.user_accounts u
      join public.organization_memberships m
        on m.account_id = u.id
       and m.organization_id = v_case.organization_id
       and m.status = 'active'
       and m.joined_on <= current_date
      where u.id = v_second_manager_account_id and u.status = 'active'
    ) then
      raise exception 'The additional manager must have an active personal account and organization membership'
        using errcode = '23514';
    end if;

    if exists (
      select 1 from public.organization_office_assignments a
      where a.organization_id = v_case.organization_id
        and a.office_code = v_second_manager_role
        and a.status = 'active'
    ) then
      raise exception 'The additional manager responsibility is already occupied'
        using errcode = '23505';
    end if;

    insert into public.organization_office_assignments(
      organization_id, account_id, office_code, status,
      assigned_on, assigned_by_account_id
    ) values (
      v_case.organization_id, v_second_manager_account_id,
      v_second_manager_role, 'active', current_date, v_actor
    );

    if not app_private.organization_has_two_active_managers(v_case.organization_id) then
      raise exception 'The proposed appointments do not restore two distinct active managers'
        using errcode = '23514';
    end if;
  elsif v_second_manager_account_id is not null or v_second_manager_role is not null then
    raise exception 'An additional manager is not required for this recovery case'
      using errcode = '22023';
  end if;

  perform app_private.assert_two_active_organization_managers(v_case.organization_id);

  update public.organization_governance_recovery_cases
  set status = 'resolved',
      resolved_at = v_now,
      resolution_reference = pg_catalog.btrim(p_resolution_reference),
      resolved_by_account_id = v_actor,
      successor_account_id = p_successor_account_id,
      successor_responsibility_code = p_successor_responsibility_code,
      successor_statutory_capacity = pg_catalog.btrim(p_successor_statutory_capacity),
      second_manager_account_id = v_second_manager_account_id,
      second_manager_responsibility_code = v_second_manager_role
  where id = p_case_id;

  select display_name into v_org_name
  from public.organizations where id = v_case.organization_id;

  insert into public.user_notifications(
    recipient_account_id, notification_type, title, body,
    resource_type, resource_id, metadata
  ) values (
    v_case.affected_account_id,
    'organization.governance_recovery_resolved',
    'La gouvernance de votre Organisation est rétablie',
    'L’autorité centrale a vérifié les confirmations et les justificatifs, puis enregistré la désignation du successeur. Vous pouvez maintenant demander la réactivation de votre compte personnel après une nouvelle connexion et vérification de votre identité.',
    'organization_governance_recovery_case', p_case_id,
    pg_catalog.jsonb_build_object('organization_id', v_case.organization_id,
      'organization_name', v_org_name)
  );

  insert into public.user_notifications(
    recipient_account_id, notification_type, title, body,
    resource_type, resource_id, metadata
  )
  select recipients.account_id,
    'organization.governance_recovery_resolved',
    'Rétablissement de la gouvernance confirmé',
    'L’autorité centrale a vérifié les confirmations indépendantes et les justificatifs. Le successeur et les responsables applicatifs nécessaires sont désormais enregistrés.',
    'organization_governance_recovery_case', p_case_id,
    pg_catalog.jsonb_build_object('organization_id', v_case.organization_id,
      'organization_name', v_org_name)
  from app_private.organization_closure_notification_recipients(v_case.organization_id) recipients
  where recipients.account_id <> v_case.affected_account_id;

  perform app_private.write_audit_event(
    v_actor, 'organization.governance_recovery_resolved',
    'organization', v_case.organization_id, 'success',
    pg_catalog.jsonb_build_object('case_id', p_case_id,
      'successor_account_id', p_successor_account_id,
      'successor_responsibility_code', p_successor_responsibility_code,
      'second_manager_account_id', v_second_manager_account_id,
      'second_manager_responsibility_code', v_second_manager_role,
      'independent_confirmations', v_confirmation_count), null
  );
end;
$$;

create function public.get_my_governance_recovery_holds()
returns table(
  case_id uuid,
  organization_id uuid,
  organization_name text,
  case_status text,
  opened_at timestamptz,
  confirmations_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.user_accounts u
    where u.id = v_actor and u.status = 'suspended'
  ) then
    return;
  end if;

  return query
    select c.id, c.organization_id, o.display_name, c.status, c.opened_at,
      (select pg_catalog.count(*) from public.organization_governance_recovery_confirmations x
       where x.case_id = c.id)
    from public.organization_governance_recovery_cases c
    join public.organizations o on o.id = c.organization_id
    where c.affected_account_id = v_actor
    order by c.opened_at;
end;
$;

create function public.get_my_governance_recovery_holds()
returns table(
  case_id uuid,
  organization_id uuid,
  organization_name text,
  case_status text,
  opened_at timestamptz,
  confirmations_count bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.user_accounts u
    where u.id = v_actor and u.status = 'suspended'
  ) then
    return;
  end if;

  return query
    select c.id, c.organization_id, o.display_name, c.status, c.opened_at,
      (select pg_catalog.count(*) from public.organization_governance_recovery_confirmations x
       where x.case_id = c.id)
    from public.organization_governance_recovery_cases c
    join public.organizations o on o.id = c.organization_id
    where c.affected_account_id = v_actor
    order by c.opened_at;
end;$$;

create table public.account_reactivation_events (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  account_id uuid not null references public.user_accounts(id) on delete restrict,
  closure_request_id uuid not null references public.account_closure_requests(id) on delete restrict,
  identity_verified_at timestamptz not null,
  identity_verification_method text not null,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint account_reactivation_events_method_check
    check (identity_verification_method = 'recent_verified_email_sign_in')
);

alter table public.account_reactivation_events enable row level security;
alter table public.account_reactivation_events force row level security;
revoke all on table public.account_reactivation_events
  from public, anon, authenticated, service_role;

create function public.can_reactivate_my_account()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_request_id uuid;
  v_last_sign_in_at timestamptz;
  v_email_confirmed_at timestamptz;
begin
  if v_actor is null
    or not exists (
      select 1 from public.user_accounts u
      where u.id = v_actor and u.status = 'suspended'
    )
  then
    return false;
  end if;

  select r.id into v_request_id
  from public.account_closure_requests r
  where r.account_id = v_actor and r.status = 'suspended'
  order by r.requested_at desc
  limit 1;

  if v_request_id is null then
    return false;
  end if;

  select au.last_sign_in_at, au.email_confirmed_at
    into v_last_sign_in_at, v_email_confirmed_at
  from auth.users au where au.id = v_actor;

  if v_email_confirmed_at is null
    or v_last_sign_in_at is null
    or v_last_sign_in_at < pg_catalog.statement_timestamp() - interval '15 minutes'
  then
    return false;
  end if;

  if exists (
    select 1
    from public.account_closure_request_organizations ro
    join public.organizations o on o.id = ro.organization_id
    where ro.request_id = v_request_id
      and o.verification_status = 'verified'
      and (
        exists (
          select 1 from public.organization_governance_recovery_cases c
          where c.closure_request_id = v_request_id
            and c.organization_id = ro.organization_id
            and c.status = 'open'
        )
        or not app_private.organization_has_two_active_managers(ro.organization_id)
      )
  ) then
    return false;
  end if;

  return true;
end;
$$;

create function public.request_account_reactivation()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_request_id uuid;
  v_last_sign_in_at timestamptz;
  v_org record;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not public.can_reactivate_my_account() then
    raise exception 'Governance recovery must be complete and a recent verified sign-in is required'
      using errcode = '42501';
  end if;

  select r.id into v_request_id
  from public.account_closure_requests r
  where r.account_id = v_actor and r.status = 'suspended'
  order by r.requested_at desc
  limit 1
  for update;

  select au.last_sign_in_at into v_last_sign_in_at
  from auth.users au where au.id = v_actor;

  update public.user_accounts
  set status = 'active'
  where id = v_actor and status = 'suspended';

  update public.account_closure_requests
  set status = 'reactivated',
      reactivated_at = pg_catalog.clock_timestamp()
  where id = v_request_id and status = 'suspended';

  insert into public.account_reactivation_events(
    account_id, closure_request_id, identity_verified_at,
    identity_verification_method
  ) values (
    v_actor, v_request_id, v_last_sign_in_at,
    'recent_verified_email_sign_in'
  );

  insert into public.user_notifications(
    recipient_account_id, notification_type, title, body,
    resource_type, resource_id, metadata
  ) values (
    v_actor,
    'account.reactivated',
    'Votre compte personnel est réactivé',
    'Votre identité a été vérifiée par une nouvelle connexion à votre adresse e-mail confirmée et la gouvernance des entités concernées est rétablie. Vos accès personnels sont de nouveau actifs.',
    'account_closure_request', v_request_id,
    pg_catalog.jsonb_build_object('identity_verified_at', v_last_sign_in_at)
  );

  for v_org in
    select ro.organization_id, o.display_name
    from public.account_closure_request_organizations ro
    join public.organizations o on o.id = ro.organization_id
    where ro.request_id = v_request_id
  loop
    insert into public.user_notifications(
      recipient_account_id, notification_type, title, body,
      resource_type, resource_id, metadata
    )
    select recipients.account_id,
      'account.reactivated',
      'Un ancien compte responsable est réactivé',
      'Le titulaire du compte a demandé et obtenu sa réactivation après vérification de son identité. Les responsabilités applicatives précédemment clôturées ne sont pas réattribuées automatiquement.',
      'account_closure_request', v_request_id,
      pg_catalog.jsonb_build_object('organization_id', v_org.organization_id,
        'organization_name', v_org.display_name)
    from app_private.organization_closure_notification_recipients(v_org.organization_id) recipients
    where recipients.account_id <> v_actor;
  end loop;

  perform app_private.write_audit_event(
    v_actor, 'account.reactivated', 'account', v_actor, 'success',
    pg_catalog.jsonb_build_object('request_id', v_request_id,
      'identity_verification_method', 'recent_verified_email_sign_in'), null
  );
end;
$$;

revoke all on function public.get_organization_governance_recovery_case(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_organization_governance_recovery_confirmation(uuid, text, text, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.get_platform_governance_recovery_cases()
  from public, anon, authenticated, service_role;
revoke all on function public.resolve_organization_governance_recovery_case(uuid, uuid, text, text, text, uuid, text, boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_governance_recovery_holds()
  from public, anon, authenticated, service_role;
revoke all on function public.can_reactivate_my_account()
  from public, anon, authenticated, service_role;
revoke all on function public.request_account_reactivation()
  from public, anon, authenticated, service_role;

grant execute on function public.get_organization_governance_recovery_case(uuid)
  to authenticated;
grant execute on function public.submit_organization_governance_recovery_confirmation(uuid, text, text, boolean)
  to authenticated;
grant execute on function public.get_platform_governance_recovery_cases()
  to authenticated;
grant execute on function public.resolve_organization_governance_recovery_case(uuid, uuid, text, text, text, uuid, text, boolean)
  to authenticated;
grant execute on function public.get_my_governance_recovery_holds()
  to authenticated;
grant execute on function public.can_reactivate_my_account()
  to authenticated;
grant execute on function public.request_account_reactivation()
  to authenticated;

comment on table public.organization_governance_recovery_confirmations is
  'Two independent member confirmations for central governance recovery. Statutory capacity and supporting-document references are recorded separately and verified by a platform administrator.';
comment on function public.resolve_organization_governance_recovery_case(uuid, uuid, text, text, text, uuid, text, boolean) is
  'Platform-administrator-only central recovery. Requires two independent confirmations, records document verification, appoints a successor and, only if needed, a second active manager. It never reactivates the suspended personal account.';
comment on function public.request_account_reactivation() is
  'Account-holder-only reactivation after all affected verified organizations have restored two active managers and the holder has recently signed in to their confirmed email identity.';

commit;
