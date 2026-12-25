-- Archery Manager V2
-- Account closure requests for people holding organization application responsibilities.
-- A request is deliberately kept separate from user_accounts.status: the account
-- remains fully usable throughout the 30-calendar-day notice period.

begin;

create table public.account_closure_requests (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  account_id uuid not null references public.user_accounts(id) on delete restrict,
  requested_at timestamptz not null default pg_catalog.clock_timestamp(),
  due_at timestamptz not null,
  status text not null default 'pending',
  cancelled_at timestamptz,
  completed_at timestamptz,
  last_reminder_at timestamptz,
  constraint account_closure_requests_status_check
    check (status in ('pending', 'cancelled', 'completed', 'suspended')),
  constraint account_closure_requests_due_check
    check (due_at = requested_at + interval '30 days'),
  constraint account_closure_requests_lifecycle_check
    check (
      (status = 'pending' and cancelled_at is null and completed_at is null)
      or (status = 'cancelled' and cancelled_at is not null and completed_at is null)
      or (status in ('completed', 'suspended') and completed_at is not null and cancelled_at is null)
    )
);

create unique index account_closure_requests_one_pending_per_account
  on public.account_closure_requests(account_id)
  where status = 'pending';
create index account_closure_requests_due_idx
  on public.account_closure_requests(due_at)
  where status = 'pending';

create table public.account_closure_request_organizations (
  request_id uuid not null references public.account_closure_requests(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  primary key (request_id, organization_id)
);

create index account_closure_request_organizations_org_idx
  on public.account_closure_request_organizations(organization_id, request_id);

create table public.user_notifications (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  recipient_account_id uuid not null references public.user_accounts(id) on delete restrict,
  notification_type text not null,
  title text not null,
  body text not null,
  resource_type text,
  resource_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  read_at timestamptz,
  constraint user_notifications_type_check
    check (notification_type ~ '^[a-z][a-z0-9_.:-]{1,79}$'),
  constraint user_notifications_title_check
    check (pg_catalog.char_length(title) between 1 and 160),
  constraint user_notifications_body_check
    check (pg_catalog.char_length(body) between 1 and 1000),
  constraint user_notifications_metadata_check
    check (pg_catalog.jsonb_typeof(metadata) = 'object'
      and pg_catalog.octet_length(metadata::text) <= 4096)
);

create index user_notifications_recipient_created_idx
  on public.user_notifications(recipient_account_id, created_at desc);
create index user_notifications_unread_idx
  on public.user_notifications(recipient_account_id, created_at desc)
  where read_at is null;

alter table public.account_closure_requests enable row level security;
alter table public.account_closure_requests force row level security;
alter table public.account_closure_request_organizations enable row level security;
alter table public.account_closure_request_organizations force row level security;
alter table public.user_notifications enable row level security;
alter table public.user_notifications force row level security;

revoke all on table public.account_closure_requests,
  public.account_closure_request_organizations,
  public.user_notifications
  from public, anon, authenticated, service_role;
grant select on table public.user_notifications to authenticated;

create policy user_notifications_read_own
on public.user_notifications
for select to authenticated
using (recipient_account_id = (select auth.uid()));

create function app_private.organization_closure_notification_recipients(
  p_organization_id uuid
)
returns table(account_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct eligible.account_id
  from (
    select a.account_id
    from public.organization_office_assignments a
    join public.organization_memberships m
      on m.organization_id = a.organization_id
     and m.account_id = a.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = a.account_id and u.status = 'active'
    where a.organization_id = p_organization_id
      and a.status = 'active'
      and a.assigned_on <= current_date
      and a.office_code in ('president', 'secretary', 'treasurer', 'it_manager')

    union

    select vp.account_id
    from public.organization_presidential_delegations d
    join public.organization_office_assignments vp
      on vp.id = d.vice_president_assignment_id
     and vp.status = 'active'
     and vp.assigned_on <= current_date
    join public.organization_memberships m
      on m.organization_id = vp.organization_id
     and m.account_id = vp.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = vp.account_id and u.status = 'active'
    where d.organization_id = p_organization_id
      and d.starts_at <= pg_catalog.statement_timestamp()
      and d.ends_at is null

    union

    select d.adjunct_account_id
    from public.organization_adjunct_delegations d
    join public.organization_adjunct_activations activation
      on activation.delegation_id = d.id
     and activation.starts_at <= pg_catalog.statement_timestamp()
     and activation.ends_at is null
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = d.adjunct_account_id and u.status = 'active'
    where d.organization_id = p_organization_id
      and d.status = 'active'
      and d.assigned_on <= current_date
  ) eligible;
$$;

revoke all on function app_private.organization_closure_notification_recipients(uuid)
  from public, anon, authenticated, service_role;

create function public.request_account_closure()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_request_id uuid;
  v_requested_at timestamptz;
  v_due_at timestamptz;
  v_organization_ids uuid[];
  v_organization_id uuid;
  v_org_name text;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.user_accounts u
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'An active personal account is required'
      using errcode = '42501';
  end if;

  select pg_catalog.array_agg(distinct role_org.organization_id order by role_org.organization_id)
    into v_organization_ids
  from (
    select a.organization_id
    from public.organization_office_assignments a
    where a.account_id = v_actor and a.status = 'active'
      and a.assigned_on <= current_date
    union
    select d.organization_id
    from public.organization_adjunct_delegations d
    where d.adjunct_account_id = v_actor and d.status = 'active'
      and d.assigned_on <= current_date
    union
    select d.organization_id
    from public.organization_adjunct_delegations d
    join public.organization_office_assignments titular
      on titular.id = d.titular_assignment_id
    where titular.account_id = v_actor and titular.status = 'active'
      and d.status = 'active' and d.assigned_on <= current_date
    union
    select d.organization_id
    from public.organization_presidential_delegations d
    join public.organization_office_assignments vp
      on vp.id = d.vice_president_assignment_id
    where vp.account_id = v_actor and vp.status = 'active'
      and d.ends_at is null and d.starts_at <= pg_catalog.statement_timestamp()
  ) role_org;

  if coalesce(pg_catalog.cardinality(v_organization_ids), 0) = 0 then
    raise exception 'This 30-day governance closure procedure applies to accounts holding an active organization application responsibility'
      using errcode = '22023';
  end if;

  v_requested_at := pg_catalog.clock_timestamp();
  v_due_at := v_requested_at + interval '30 days';

  insert into public.account_closure_requests(account_id, requested_at, due_at, last_reminder_at)
  values (v_actor, v_requested_at, v_due_at, v_requested_at)
  returning id into v_request_id;

  foreach v_organization_id in array v_organization_ids
  loop
    insert into public.account_closure_request_organizations(request_id, organization_id)
    values (v_request_id, v_organization_id);

    select o.display_name into v_org_name
    from public.organizations o where o.id = v_organization_id;

    insert into public.user_notifications(
      recipient_account_id, notification_type, title, body,
      resource_type, resource_id, metadata
    )
    select recipients.account_id,
      'account.closure_requested',
      'Départ d’un responsable à organiser',
      'Un responsable a demandé la fermeture de son compte. Votre Organisation dispose de 30 jours pour organiser la continuité de ses responsabilités.',
      'account_closure_request', v_request_id,
      pg_catalog.jsonb_build_object('organization_id', v_organization_id,
        'organization_name', coalesce(v_org_name, 'Organisation'))
    from app_private.organization_closure_notification_recipients(v_organization_id) recipients
    where recipients.account_id <> v_actor;
  end loop;

  insert into public.user_notifications(
    recipient_account_id, notification_type, title, body,
    resource_type, resource_id, metadata
  ) values (
    v_actor,
    'account.closure_requested',
    'Demande de fermeture enregistrée',
    'Votre compte reste pleinement accessible pendant 30 jours. Vous pouvez annuler cette demande pendant ce délai.',
    'account_closure_request', v_request_id,
    pg_catalog.jsonb_build_object('due_at', v_due_at, 'organization_count', pg_catalog.cardinality(v_organization_ids))
  );

  perform app_private.write_audit_event(
    v_actor, 'account.closure_requested', 'account', v_actor, 'success',
    pg_catalog.jsonb_build_object('request_id', v_request_id,
      'due_at', v_due_at, 'affected_organization_count', pg_catalog.cardinality(v_organization_ids)),
    null
  );

  return v_request_id;
end;
$$;

create function public.cancel_account_closure_request()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_request public.account_closure_requests%rowtype;
  v_org record;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select * into v_request
  from public.account_closure_requests
  where account_id = v_actor and status = 'pending'
  order by requested_at desc
  limit 1
  for update;

  if not found then
    raise exception 'No pending account closure request exists'
      using errcode = 'P0002';
  end if;

  if pg_catalog.clock_timestamp() >= v_request.due_at then
    raise exception 'The 30-day closure period has elapsed'
      using errcode = '22023';
  end if;

  update public.account_closure_requests
  set status = 'cancelled', cancelled_at = pg_catalog.clock_timestamp()
  where id = v_request.id;

  insert into public.user_notifications(
    recipient_account_id, notification_type, title, body,
    resource_type, resource_id, metadata
  ) values (
    v_actor, 'account.closure_cancelled',
    'Demande de fermeture annulée',
    'Votre demande de fermeture a été annulée. Votre compte et vos responsabilités restent inchangés.',
    'account_closure_request', v_request.id, '{}'::jsonb
  );

  for v_org in
    select o.id, o.display_name
    from public.account_closure_request_organizations ro
    join public.organizations o on o.id = ro.organization_id
    where ro.request_id = v_request.id
  loop
    insert into public.user_notifications(
      recipient_account_id, notification_type, title, body,
      resource_type, resource_id, metadata
    )
    select recipients.account_id,
      'account.closure_cancelled',
      'Demande de fermeture annulée',
      'La demande de fermeture du compte du responsable a été annulée. Aucune transition de responsabilité n’est requise au titre de cette demande.',
      'account_closure_request', v_request.id,
      pg_catalog.jsonb_build_object('organization_id', v_org.id, 'organization_name', v_org.display_name)
    from app_private.organization_closure_notification_recipients(v_org.id) recipients
    where recipients.account_id <> v_actor;
  end loop;

  perform app_private.write_audit_event(
    v_actor, 'account.closure_cancelled', 'account', v_actor, 'success',
    pg_catalog.jsonb_build_object('request_id', v_request.id), null
  );
end;
$$;

create function public.get_my_account_closure_request()
returns table(
  request_id uuid,
  requested_at timestamptz,
  due_at timestamptz,
  status text,
  cancelled_at timestamptz,
  completed_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.requested_at, r.due_at, r.status, r.cancelled_at, r.completed_at
  from public.account_closure_requests r
  where r.account_id = auth.uid()
  order by r.requested_at desc
  limit 1;
$$;

create function public.get_my_notifications(p_limit integer default 50)
returns table(
  notification_id uuid,
  notification_type text,
  title text,
  body text,
  resource_type text,
  resource_id uuid,
  metadata jsonb,
  created_at timestamptz,
  read_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_limit is null or p_limit not between 1 and 100 then
    raise exception 'Notification limit must be between 1 and 100' using errcode = '22023';
  end if;

  return query
    select n.id, n.notification_type, n.title, n.body,
      n.resource_type, n.resource_id, n.metadata, n.created_at, n.read_at
    from public.user_notifications n
    where n.recipient_account_id = auth.uid()
    order by n.created_at desc
    limit p_limit;
end;
$$;

create function public.mark_my_notification_read(p_notification_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  update public.user_notifications
  set read_at = coalesce(read_at, pg_catalog.clock_timestamp())
  where id = p_notification_id
    and recipient_account_id = auth.uid();
  if not found then
    raise exception 'Notification not found' using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function public.request_account_closure()
  from public, anon, authenticated, service_role;
revoke all on function public.cancel_account_closure_request()
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_account_closure_request()
  from public, anon, authenticated, service_role;
revoke all on function public.get_my_notifications(integer)
  from public, anon, authenticated, service_role;
revoke all on function public.mark_my_notification_read(uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.request_account_closure() to authenticated;
grant execute on function public.cancel_account_closure_request() to authenticated;
grant execute on function public.get_my_account_closure_request() to authenticated;
grant execute on function public.get_my_notifications(integer) to authenticated;
grant execute on function public.mark_my_notification_read(uuid) to authenticated;

comment on table public.account_closure_requests is
  'Audited 30-calendar-day closure requests for accounts with active organization application responsibilities. user_accounts.status intentionally remains active until the deadline is processed.';
comment on table public.user_notifications is
  'In-app notifications addressed to one personal account. Users can read only their own notifications; delivery is recorded independently from email delivery.';
comment on function public.request_account_closure() is
  'Starts a 30-calendar-day account closure notice period for an account holding active organization application responsibilities. The account and its permissions remain active during the period.';
comment on function public.cancel_account_closure_request() is
  'Allows the account holder to cancel their own pending closure request before the 30-day deadline.';

commit;
