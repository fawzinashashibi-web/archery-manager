-- Archery Manager V2
-- Lot 1 — organization statutory office assignments.
--
-- Statutory offices are not generic application permissions. This register
-- stores who holds an office; adjunct delegations and temporary activations
-- are separate concepts and are intentionally not represented here.
-- No browser-facing RPC or table access is granted by this migration.

begin;

create table public.organization_office_assignments (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  office_code text not null,
  status text not null default 'active',
  assigned_on date not null,
  assigned_by_account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  ended_on date,
  ended_by_account_id uuid
    references public.user_accounts (id) on delete restrict,
  end_reason text,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_office_assignments_office_check
    check (office_code in (
      'president',
      'secretary',
      'treasurer',
      'it_manager',
      'vice_president'
    )),
  constraint organization_office_assignments_status_check
    check (status in ('active', 'ended')),
  constraint organization_office_assignments_lifecycle_check
    check (
      (status = 'active'
        and ended_on is null
        and ended_by_account_id is null
        and end_reason is null)
      or
      (status = 'ended'
        and ended_on is not null
        and ended_on >= assigned_on
        and ended_by_account_id is not null
        and end_reason is not null
        and pg_catalog.char_length(pg_catalog.btrim(end_reason)) between 3 and 500)
    )
);

comment on table public.organization_office_assignments is
  'Historical statutory office assignments in an organization. Office holding is distinct from application authorizations and temporary delegations.';
comment on column public.organization_office_assignments.assigned_by_account_id is
  'Account that recorded the assignment after the required governance checks; this field alone does not grant authority.';
comment on column public.organization_office_assignments.office_code is
  'president, secretary, treasurer, it_manager or vice_president. Adjuncts are not statutory officeholders in this register.';

create unique index organization_office_assignments_one_active_office_idx
  on public.organization_office_assignments (organization_id, office_code)
  where status = 'active';

create index organization_office_assignments_account_idx
  on public.organization_office_assignments (account_id, status, assigned_on desc);

create index organization_office_assignments_org_idx
  on public.organization_office_assignments (organization_id, status, office_code);

create function app_private.validate_organization_office_assignment()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_has_active_membership boolean;
begin
  if tg_op = 'INSERT' then
    select exists (
      select 1
      from public.organization_memberships m
      where m.organization_id = new.organization_id
        and m.account_id = new.account_id
        and m.status = 'active'
    ) into v_has_active_membership;

    if not v_has_active_membership then
      raise exception 'An officeholder must have an active organization membership'
        using errcode = '23514';
    end if;

    if new.status <> 'active' then
      raise exception 'Office assignments must be created active'
        using errcode = '23514';
    end if;

    if new.office_code in ('president', 'treasurer', 'it_manager')
      and exists (
        select 1
        from public.organization_office_assignments a
        where a.organization_id = new.organization_id
          and a.account_id = new.account_id
          and a.status = 'active'
          and (
            (new.office_code = 'president' and a.office_code in ('treasurer', 'it_manager'))
            or (new.office_code in ('treasurer', 'it_manager') and a.office_code = 'president')
          )
      )
    then
      raise exception 'The president cannot also hold the treasurer or IT manager office'
        using errcode = '23514';
    end if;

    return new;
  end if;

  if tg_op = 'UPDATE' then
    if old.status <> 'active' or new.status <> 'ended' then
      raise exception 'An office assignment can only transition once from active to ended'
        using errcode = '55000';
    end if;

    if new.id is distinct from old.id
      or new.organization_id is distinct from old.organization_id
      or new.account_id is distinct from old.account_id
      or new.office_code is distinct from old.office_code
      or new.assigned_on is distinct from old.assigned_on
      or new.assigned_by_account_id is distinct from old.assigned_by_account_id
      or new.created_at is distinct from old.created_at
    then
      raise exception 'The identity and provenance of an office assignment are immutable'
        using errcode = '55000';
    end if;

    return new;
  end if;

  return new;
end;
$$;

revoke all on function app_private.validate_organization_office_assignment()
  from public, anon, authenticated, service_role;

create trigger organization_office_assignments_validate
before insert or update on public.organization_office_assignments
for each row execute function app_private.validate_organization_office_assignment();

create function app_private.prevent_organization_office_assignment_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Organization office assignments cannot be deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_office_assignment_delete()
  from public, anon, authenticated, service_role;

create trigger organization_office_assignments_reject_delete
before delete on public.organization_office_assignments
for each row execute function app_private.prevent_organization_office_assignment_delete();

create table public.organization_office_assignment_events (
  id bigint generated always as identity primary key,
  assignment_id uuid not null
    references public.organization_office_assignments (id) on delete restrict,
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  event_type text not null,
  effective_on date not null,
  actor_account_id uuid
    references public.user_accounts (id) on delete set null,
  reason text,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_office_assignment_events_type_check
    check (event_type in ('office_assigned', 'office_ended')),
  constraint organization_office_assignment_events_reason_check
    check (reason is null or pg_catalog.char_length(reason) <= 500)
);

comment on table public.organization_office_assignment_events is
  'Append-only history of statutory office assignment and termination events.';

create index organization_office_assignment_events_assignment_idx
  on public.organization_office_assignment_events (assignment_id, recorded_at);

create function app_private.record_organization_office_assignment_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.organization_office_assignment_events (
      assignment_id, organization_id, account_id, event_type,
      effective_on, actor_account_id
    ) values (
      new.id, new.organization_id, new.account_id, 'office_assigned',
      new.assigned_on, new.assigned_by_account_id
    );
  elsif tg_op = 'UPDATE' then
    insert into public.organization_office_assignment_events (
      assignment_id, organization_id, account_id, event_type,
      effective_on, actor_account_id, reason
    ) values (
      new.id, new.organization_id, new.account_id, 'office_ended',
      new.ended_on, new.ended_by_account_id, new.end_reason
    );
  end if;

  return new;
end;
$$;

revoke all on function app_private.record_organization_office_assignment_event()
  from public, anon, authenticated, service_role;

create trigger organization_office_assignments_record_event
after insert or update on public.organization_office_assignments
for each row execute function app_private.record_organization_office_assignment_event();

create function app_private.prevent_organization_office_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Organization office assignment events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_office_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_office_assignment_events_reject_row_mutation
before update or delete on public.organization_office_assignment_events
for each row execute function app_private.prevent_organization_office_event_mutation();

create trigger organization_office_assignment_events_reject_truncate
before truncate on public.organization_office_assignment_events
for each statement execute function app_private.prevent_organization_office_event_mutation();

alter table public.organization_office_assignments enable row level security;
alter table public.organization_office_assignments force row level security;
alter table public.organization_office_assignment_events enable row level security;
alter table public.organization_office_assignment_events force row level security;

revoke all on table public.organization_office_assignments,
  public.organization_office_assignment_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_office_assignment_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert, update on table public.organization_office_assignments to service_role;
grant select, insert on table public.organization_office_assignment_events to service_role;
grant usage, select on sequence public.organization_office_assignment_events_id_seq to service_role;

commit;
