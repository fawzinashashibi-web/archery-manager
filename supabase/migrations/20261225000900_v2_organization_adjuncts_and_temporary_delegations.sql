-- Archery Manager V2
-- Lot 1 — adjunct missions and explicit temporary presidential activations.
--
-- This migration records governance facts only. It does not expose browser
-- access or turn descriptive adjunct tasks into executable permissions.
-- The application service must authorize every activation and operation.

begin;

-- A membership cannot end while the person still holds a statutory office.
-- The office must first be ended (or ended in the same transaction).
create function app_private.prevent_membership_end_with_active_office()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status = 'ended'
    and (
      exists (
        select 1
        from public.organization_office_assignments a
        where a.organization_id = old.organization_id
          and a.account_id = old.account_id
          and a.status = 'active'
      )
      or exists (
        select 1
        from public.organization_adjunct_delegations d
        where d.organization_id = old.organization_id
          and d.adjunct_account_id = old.account_id
          and d.status = 'active'
      )
    )
  then
    raise exception 'End statutory office assignments and adjunct appointments before ending organization membership'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function app_private.prevent_membership_end_with_active_office()
  from public, anon, authenticated, service_role;

create trigger organization_memberships_require_office_closure
before update on public.organization_memberships
for each row execute function app_private.prevent_membership_end_with_active_office();

-- Adjuncts are not statutory officeholders. Only Secretary and Treasurer
-- may appoint an adjunct; the titular personally defines the recorded tasks.
create table public.organization_adjunct_delegations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  titular_assignment_id uuid not null
    references public.organization_office_assignments (id) on delete restrict,
  adjunct_account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  assigned_by_account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  status text not null default 'active',
  assigned_on date not null,
  ended_on date,
  ended_by_account_id uuid
    references public.user_accounts (id) on delete restrict,
  end_reason text,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_adjunct_delegations_status_check
    check (status in ('active', 'ended')),
  constraint organization_adjunct_delegations_lifecycle_check
    check (
      (status = 'active' and ended_on is null and ended_by_account_id is null and end_reason is null)
      or
      (status = 'ended' and ended_on is not null and ended_on >= assigned_on
        and ended_by_account_id is not null
        and end_reason is not null
        and pg_catalog.char_length(pg_catalog.btrim(end_reason)) between 3 and 500)
    ),
  constraint organization_adjunct_delegations_not_self_check
    check (adjunct_account_id <> assigned_by_account_id)
);

create unique index organization_adjunct_delegations_one_active_pair_idx
  on public.organization_adjunct_delegations (titular_assignment_id, adjunct_account_id)
  where status = 'active';

create index organization_adjunct_delegations_adjunct_idx
  on public.organization_adjunct_delegations (adjunct_account_id, status);

create function app_private.validate_organization_adjunct_delegation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_titular_account_id uuid;
  v_office_code text;
  v_titular_status text;
  v_has_membership boolean;
begin
  if tg_op = 'INSERT' then
    select a.account_id, a.office_code, a.status
      into v_titular_account_id, v_office_code, v_titular_status
    from public.organization_office_assignments a
    where a.id = new.titular_assignment_id
      and a.organization_id = new.organization_id;

    if not found or v_titular_status <> 'active'
      or v_office_code not in ('secretary', 'treasurer')
      or new.assigned_by_account_id <> v_titular_account_id
    then
      raise exception 'Only the active Secretary or Treasurer may appoint their own adjunct'
        using errcode = '23514';
    end if;

    if new.status <> 'active' then
      raise exception 'Adjunct delegations must be created active'
        using errcode = '23514';
    end if;

    select exists (
      select 1 from public.organization_memberships m
      where m.organization_id = new.organization_id
        and m.account_id = new.adjunct_account_id
        and m.status = 'active'
    ) into v_has_membership;

    if not v_has_membership then
      raise exception 'An adjunct must have an active organization membership'
        using errcode = '23514';
    end if;

    return new;
  end if;

  if old.status <> 'active' or new.status <> 'ended'
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.titular_assignment_id is distinct from old.titular_assignment_id
    or new.adjunct_account_id is distinct from old.adjunct_account_id
    or new.assigned_by_account_id is distinct from old.assigned_by_account_id
    or new.assigned_on is distinct from old.assigned_on
    or new.created_at is distinct from old.created_at
  then
    raise exception 'An adjunct delegation can only transition once from active to ended; its identity is immutable'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke all on function app_private.validate_organization_adjunct_delegation()
  from public, anon, authenticated, service_role;

create trigger organization_adjunct_delegations_validate
before insert or update on public.organization_adjunct_delegations
for each row execute function app_private.validate_organization_adjunct_delegation();

create function app_private.prevent_adjunct_delegation_end_with_open_activation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status = 'ended'
    and exists (
      select 1 from public.organization_adjunct_activations a
      where a.delegation_id = old.id and a.ends_at is null
    )
  then
    raise exception 'Deactivate an adjunct before ending the adjunct appointment'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function app_private.prevent_adjunct_delegation_end_with_open_activation()
  from public, anon, authenticated, service_role;

create trigger organization_adjunct_delegations_close_activation_first
before update on public.organization_adjunct_delegations
for each row execute function app_private.prevent_adjunct_delegation_end_with_open_activation();

create function app_private.prevent_organization_adjunct_delegation_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Adjunct delegation records cannot be deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_adjunct_delegation_delete()
  from public, anon, authenticated, service_role;

create trigger organization_adjunct_delegations_reject_delete
before delete on public.organization_adjunct_delegations
for each row execute function app_private.prevent_organization_adjunct_delegation_delete();

-- Task descriptions are immutable historical scope statements, not executable
-- permission codes. The service must map only explicitly approved operations.
create table public.organization_adjunct_tasks (
  id bigint generated always as identity primary key,
  delegation_id uuid not null
    references public.organization_adjunct_delegations (id) on delete restrict,
  task_label text not null,
  task_description text,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_adjunct_tasks_label_check
    check (pg_catalog.char_length(pg_catalog.btrim(task_label)) between 2 and 120),
  constraint organization_adjunct_tasks_description_check
    check (task_description is null or pg_catalog.char_length(task_description) <= 1000)
);

create index organization_adjunct_tasks_delegation_idx
  on public.organization_adjunct_tasks (delegation_id, recorded_at);

create function app_private.validate_organization_adjunct_task()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.organization_adjunct_delegations d
    where d.id = new.delegation_id and d.status = 'active'
  ) then
    raise exception 'Tasks can only be recorded for an active adjunct delegation'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function app_private.validate_organization_adjunct_task()
  from public, anon, authenticated, service_role;

create trigger organization_adjunct_tasks_validate
before insert on public.organization_adjunct_tasks
for each row execute function app_private.validate_organization_adjunct_task();

create function app_private.prevent_organization_adjunct_task_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Adjunct task records are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_adjunct_task_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_adjunct_tasks_reject_mutation
before update or delete on public.organization_adjunct_tasks
for each row execute function app_private.prevent_organization_adjunct_task_mutation();

create trigger organization_adjunct_tasks_reject_truncate
before truncate on public.organization_adjunct_tasks
for each statement execute function app_private.prevent_organization_adjunct_task_mutation();

-- Temporary activation of an adjunct during the titular's absence is an
-- explicit, dated, reasoned record; it is never inferred from mere absence.
create table public.organization_adjunct_activations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  delegation_id uuid not null
    references public.organization_adjunct_delegations (id) on delete restrict,
  activated_by_account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  activation_reason text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  deactivated_by_account_id uuid
    references public.user_accounts (id) on delete restrict,
  deactivation_reason text,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_adjunct_activations_reason_check
    check (pg_catalog.char_length(pg_catalog.btrim(activation_reason)) between 3 and 500),
  constraint organization_adjunct_activations_lifecycle_check
    check (
      (ends_at is null and deactivated_by_account_id is null and deactivation_reason is null)
      or
      (ends_at is not null and ends_at > starts_at
        and deactivated_by_account_id is not null
        and deactivation_reason is not null
        and pg_catalog.char_length(pg_catalog.btrim(deactivation_reason)) between 3 and 500)
    )
);

create unique index organization_adjunct_activations_one_open_idx
  on public.organization_adjunct_activations (delegation_id)
  where ends_at is null;

create function app_private.validate_organization_adjunct_activation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1 from public.organization_adjunct_delegations d
      where d.id = new.delegation_id and d.status = 'active'
    ) then
      raise exception 'Only an active adjunct delegation can be temporarily activated'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if old.ends_at is not null or new.ends_at is null
    or new.id is distinct from old.id
    or new.delegation_id is distinct from old.delegation_id
    or new.activated_by_account_id is distinct from old.activated_by_account_id
    or new.activation_reason is distinct from old.activation_reason
    or new.starts_at is distinct from old.starts_at
    or new.created_at is distinct from old.created_at
  then
    raise exception 'An adjunct activation can only be ended once; its identity is immutable'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke all on function app_private.validate_organization_adjunct_activation()
  from public, anon, authenticated, service_role;

create trigger organization_adjunct_activations_validate
before insert or update on public.organization_adjunct_activations
for each row execute function app_private.validate_organization_adjunct_activation();

-- Presidential delegation to the Vice-President is a separate mechanism.
-- It requires an explicit President request or a verified central exception.
create table public.organization_presidential_delegations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  vice_president_assignment_id uuid not null
    references public.organization_office_assignments (id) on delete restrict,
  activation_source text not null,
  activated_by_account_id uuid
    references public.user_accounts (id) on delete restrict,
  central_case_reference text,
  activation_reason text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  ended_by_account_id uuid
    references public.user_accounts (id) on delete restrict,
  end_reason text,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_presidential_delegations_source_check
    check (activation_source in ('president_request', 'central_verified_exception')),
  constraint organization_presidential_delegations_actor_check
    check (
      (activation_source = 'president_request'
        and activated_by_account_id is not null
        and central_case_reference is null)
      or
      (activation_source = 'central_verified_exception'
        and activated_by_account_id is null
        and central_case_reference is not null
        and pg_catalog.char_length(pg_catalog.btrim(central_case_reference)) between 3 and 200)
    ),
  constraint organization_presidential_delegations_reason_check
    check (pg_catalog.char_length(pg_catalog.btrim(activation_reason)) between 3 and 500),
  constraint organization_presidential_delegations_lifecycle_check
    check (
      (ends_at is null and ended_by_account_id is null and end_reason is null)
      or
      (ends_at is not null and ends_at > starts_at
        and ended_by_account_id is not null
        and end_reason is not null
        and pg_catalog.char_length(pg_catalog.btrim(end_reason)) between 3 and 500)
    )
);

create unique index organization_presidential_delegations_one_open_idx
  on public.organization_presidential_delegations (organization_id)
  where ends_at is null;

create function app_private.validate_organization_presidential_delegation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_vp_org_id uuid;
  v_vp_account_id uuid;
  v_vp_office text;
  v_vp_status text;
  v_president_account_id uuid;
  v_president_status text;
begin
  if tg_op = 'INSERT' then
    select a.organization_id, a.account_id, a.office_code, a.status
      into v_vp_org_id, v_vp_account_id, v_vp_office, v_vp_status
    from public.organization_office_assignments a
    where a.id = new.vice_president_assignment_id;

    if not found or v_vp_org_id <> new.organization_id
      or v_vp_office <> 'vice_president' or v_vp_status <> 'active'
    then
      raise exception 'Presidential delegation requires the active Vice-President of the same organization'
        using errcode = '23514';
    end if;

    if new.activated_by_account_id = v_vp_account_id then
      raise exception 'The Vice-President cannot activate their own presidential delegation'
        using errcode = '23514';
    end if;

    if new.activation_source = 'president_request' then
      select a.account_id, a.status
        into v_president_account_id, v_president_status
      from public.organization_office_assignments a
      where a.organization_id = new.organization_id
        and a.office_code = 'president' and a.status = 'active';

      if v_president_status <> 'active'
        or new.activated_by_account_id is distinct from v_president_account_id
      then
        raise exception 'Only the active President may request presidential delegation'
          using errcode = '23514';
      end if;
    end if;
    return new;
  end if;

  if old.ends_at is not null or new.ends_at is null
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.vice_president_assignment_id is distinct from old.vice_president_assignment_id
    or new.activation_source is distinct from old.activation_source
    or new.activated_by_account_id is distinct from old.activated_by_account_id
    or new.central_case_reference is distinct from old.central_case_reference
    or new.activation_reason is distinct from old.activation_reason
    or new.starts_at is distinct from old.starts_at
    or new.created_at is distinct from old.created_at
  then
    raise exception 'A presidential delegation can only be ended once; its identity is immutable'
      using errcode = '55000';
  end if;
  return new;
end;
$$;

revoke all on function app_private.validate_organization_presidential_delegation()
  from public, anon, authenticated, service_role;

create trigger organization_presidential_delegations_validate
before insert or update on public.organization_presidential_delegations
for each row execute function app_private.validate_organization_presidential_delegation();

-- Immutable history for explicit activation decisions.
create table public.organization_temporary_activation_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  activation_kind text not null,
  activation_id uuid not null,
  event_type text not null,
  effective_at timestamptz not null,
  actor_account_id uuid
    references public.user_accounts (id) on delete set null,
  source_reference text,
  reason text not null,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_temporary_activation_events_kind_check
    check (activation_kind in ('adjunct', 'presidential')),
  constraint organization_temporary_activation_events_type_check
    check (event_type in ('activated', 'deactivated')),
  constraint organization_temporary_activation_events_reference_check
    check (source_reference is null or pg_catalog.char_length(source_reference) <= 200),
  constraint organization_temporary_activation_events_reason_check
    check (pg_catalog.char_length(pg_catalog.btrim(reason)) between 3 and 500)
);

create index organization_temporary_activation_events_org_idx
  on public.organization_temporary_activation_events (organization_id, recorded_at);

create function app_private.record_temporary_activation_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org_id uuid;
  v_actor uuid;
  v_effective_at timestamptz;
  v_reason text;
  v_source_reference text;
begin
  if tg_table_name = 'organization_adjunct_activations' then
    select d.organization_id into v_org_id
    from public.organization_adjunct_delegations d where d.id = new.delegation_id;
    if tg_op = 'INSERT' then
      v_actor := new.activated_by_account_id;
      v_effective_at := new.starts_at;
      v_reason := new.activation_reason;
    else
      v_actor := new.deactivated_by_account_id;
      v_effective_at := new.ends_at;
      v_reason := new.deactivation_reason;
    end if;
    insert into public.organization_temporary_activation_events
      (organization_id, activation_kind, activation_id, event_type, effective_at, actor_account_id, reason)
    values (v_org_id, 'adjunct', new.id,
      case when tg_op = 'INSERT' then 'activated' else 'deactivated' end,
      v_effective_at, v_actor, v_reason);
  else
    v_org_id := new.organization_id;
    if tg_op = 'INSERT' then
      v_actor := new.activated_by_account_id;
      v_effective_at := new.starts_at;
      v_reason := new.activation_reason;
      v_source_reference := new.central_case_reference;
    else
      v_actor := new.ended_by_account_id;
      v_effective_at := new.ends_at;
      v_reason := new.end_reason;
      v_source_reference := new.central_case_reference;
    end if;
    insert into public.organization_temporary_activation_events
      (organization_id, activation_kind, activation_id, event_type, effective_at,
       actor_account_id, source_reference, reason)
    values (v_org_id, 'presidential', new.id,
      case when tg_op = 'INSERT' then 'activated' else 'deactivated' end,
      v_effective_at, v_actor, v_source_reference, v_reason);
  end if;
  return new;
end;
$$;

revoke all on function app_private.record_temporary_activation_event()
  from public, anon, authenticated, service_role;

create trigger organization_adjunct_activations_record_event
after insert or update on public.organization_adjunct_activations
for each row execute function app_private.record_temporary_activation_event();

create trigger organization_presidential_delegations_record_event
after insert or update on public.organization_presidential_delegations
for each row execute function app_private.record_temporary_activation_event();

create function app_private.prevent_temporary_activation_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Temporary activation events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_temporary_activation_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_temporary_activation_events_reject_row_mutation
before update or delete on public.organization_temporary_activation_events
for each row execute function app_private.prevent_temporary_activation_event_mutation();

create trigger organization_temporary_activation_events_reject_truncate
before truncate on public.organization_temporary_activation_events
for each statement execute function app_private.prevent_temporary_activation_event_mutation();

-- An office cannot end while an adjunct appointment or presidential
-- delegation still depends on it. Close temporary activations first.
create function app_private.prevent_office_end_with_active_delegations()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status = 'ended' then
    if exists (
      select 1 from public.organization_adjunct_delegations d
      where d.titular_assignment_id = old.id and d.status = 'active'
    ) then
      raise exception 'End adjunct appointments before ending the titular office'
        using errcode = '23514';
    end if;

    if exists (
      select 1 from public.organization_presidential_delegations d
      where d.organization_id = old.organization_id
        and d.ends_at is null
        and (
          d.vice_president_assignment_id = old.id
          or old.office_code = 'president'
        )
    ) then
      raise exception 'End the presidential delegation before ending the President or Vice-President office'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function app_private.prevent_office_end_with_active_delegations()
  from public, anon, authenticated, service_role;

create trigger organization_office_assignments_close_delegations_first
before update on public.organization_office_assignments
for each row execute function app_private.prevent_office_end_with_active_delegations();

-- All registers remain server-only until the authorization service exists.
alter table public.organization_adjunct_delegations enable row level security;
alter table public.organization_adjunct_delegations force row level security;
alter table public.organization_adjunct_tasks enable row level security;
alter table public.organization_adjunct_tasks force row level security;
alter table public.organization_adjunct_activations enable row level security;
alter table public.organization_adjunct_activations force row level security;
alter table public.organization_presidential_delegations enable row level security;
alter table public.organization_presidential_delegations force row level security;
alter table public.organization_temporary_activation_events enable row level security;
alter table public.organization_temporary_activation_events force row level security;

revoke all on table public.organization_adjunct_delegations,
  public.organization_adjunct_tasks,
  public.organization_adjunct_activations,
  public.organization_presidential_delegations,
  public.organization_temporary_activation_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_adjunct_tasks_id_seq,
  public.organization_temporary_activation_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert, update on table public.organization_adjunct_delegations to service_role;
grant select, insert on table public.organization_adjunct_tasks to service_role;
grant select, insert, update on table public.organization_adjunct_activations to service_role;
grant select, insert, update on table public.organization_presidential_delegations to service_role;
grant select, insert on table public.organization_temporary_activation_events to service_role;
grant usage, select on sequence public.organization_adjunct_tasks_id_seq,
  public.organization_temporary_activation_events_id_seq to service_role;

commit;
