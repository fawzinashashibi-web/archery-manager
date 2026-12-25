-- Archery Manager V2
-- Lot 1 — independent reports for organization board changes.
--
-- This register preserves the two independent declarations and their exact
-- contents. A matching pair confirms the reported board composition; it does
-- not silently rewrite application permissions or other governance records.

begin;

create table public.organization_board_change_cycles (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  opened_by_account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  status text not null default 'awaiting_confirmation',
  opened_at timestamptz not null default pg_catalog.clock_timestamp(),
  confirmed_at timestamptz,
  confirmed_president_account_id uuid
    references public.user_accounts (id) on delete restrict,
  confirmed_board_composition jsonb,
  constraint organization_board_change_cycles_status_check
    check (status in ('awaiting_confirmation', 'confirmed', 'divergent')),
  constraint organization_board_change_cycles_confirmation_check
    check (
      (status = 'confirmed'
        and confirmed_at is not null
        and confirmed_president_account_id is not null
        and confirmed_board_composition is not null
        and pg_catalog.jsonb_typeof(confirmed_board_composition) = 'object')
      or
      (status <> 'confirmed'
        and confirmed_at is null
        and confirmed_president_account_id is null
        and confirmed_board_composition is null)
    )
);

comment on table public.organization_board_change_cycles is
  'One controlled workflow for a reported change or renewal of an organization board. A matching pair applies the confirmed statutory office snapshot; application permissions remain separately managed.';
comment on column public.organization_board_change_cycles.opened_by_account_id is
  'The active President who submitted the first declaration and opened this cycle.';
comment on column public.organization_board_change_cycles.confirmed_board_composition is
  'Exact JSONB snapshot submitted independently by both reporters and confirmed only when the two snapshots match.';

create unique index organization_board_change_cycles_one_open_idx
  on public.organization_board_change_cycles (organization_id)
  where status = 'awaiting_confirmation';

create index organization_board_change_cycles_org_history_idx
  on public.organization_board_change_cycles (organization_id, opened_at desc);

create table public.organization_board_change_reports (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  cycle_id uuid not null
    references public.organization_board_change_cycles (id) on delete restrict,
  reporter_role text not null,
  reporter_account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  new_president_account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  board_composition jsonb not null,
  source_channel text not null default 'secure_space',
  source_reference text,
  received_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_board_change_reports_role_check
    check (reporter_role in (
      'president',
      'secretary',
      'secretary_adjunct',
      'treasurer',
      'treasurer_adjunct'
    )),
  constraint organization_board_change_reports_composition_check
    check (
      pg_catalog.jsonb_typeof(board_composition) = 'object'
      and pg_catalog.octet_length(board_composition::text) <= 16384
    ),
  constraint organization_board_change_reports_channel_check
    check (source_channel in ('secure_space', 'email', 'central_assisted')),
  constraint organization_board_change_reports_reference_check
    check (source_reference is null or pg_catalog.char_length(source_reference) <= 500)
);

comment on table public.organization_board_change_reports is
  'Immutable independent declarations of a new organization board composition. The second declaration is accepted only from the role required by the active governance configuration.';
comment on column public.organization_board_change_reports.board_composition is
  'Fixed five-field snapshot: president_account_id, secretary_account_id, treasurer_account_id, it_manager_account_id and nullable vice_president_account_id. Every listed person must have an active account and membership; the President cannot also be Treasurer or IT Manager.';

create unique index organization_board_change_reports_one_role_per_cycle_idx
  on public.organization_board_change_reports (cycle_id, reporter_role);

create unique index organization_board_change_reports_one_reporter_per_cycle_idx
  on public.organization_board_change_reports (cycle_id, reporter_account_id);

create index organization_board_change_reports_reporter_history_idx
  on public.organization_board_change_reports (reporter_account_id, received_at desc);

create table public.organization_board_change_events (
  id bigint generated always as identity primary key,
  cycle_id uuid not null
    references public.organization_board_change_cycles (id) on delete restrict,
  event_type text not null,
  actor_account_id uuid
    references public.user_accounts (id) on delete set null,
  report_id uuid
    references public.organization_board_change_reports (id) on delete restrict,
  details jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_board_change_events_type_check
    check (event_type in (
      'cycle_opened',
      'report_received',
      'reports_matched',
      'reports_diverged',
      'board_assignments_applied'
    )),
  constraint organization_board_change_events_details_check
    check (
      pg_catalog.jsonb_typeof(details) = 'object'
      and pg_catalog.octet_length(details::text) <= 8192
    )
);

create index organization_board_change_events_cycle_idx
  on public.organization_board_change_events (cycle_id, recorded_at);

create function app_private.validate_organization_board_change_cycle()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_president_account_id uuid;
  v_president_is_active boolean;
begin
  if new.status <> 'awaiting_confirmation' then
    raise exception 'A board-change cycle must be opened awaiting independent confirmation'
      using errcode = '23514';
  end if;

  select a.account_id into v_president_account_id
  from public.organization_office_assignments a
  where a.organization_id = new.organization_id
    and a.office_code = 'president'
    and a.status = 'active';

  select exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = new.organization_id
     and m.status = 'active'
    where u.id = v_president_account_id
      and u.status = 'active'
  ) into v_president_is_active;

  if v_president_account_id is null
    or new.opened_by_account_id <> v_president_account_id
    or not v_president_is_active
  then
    raise exception 'Only the active President can open a board-change cycle'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validate_organization_board_change_cycle()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_validate
before insert on public.organization_board_change_cycles
for each row execute function app_private.validate_organization_board_change_cycle();

create function app_private.validate_organization_board_change_report()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_cycle_status text;
  v_opened_by_account_id uuid;
  v_current_president_account_id uuid;
  v_secretary_account_id uuid;
  v_secretary_assignment_id uuid;
  v_treasurer_account_id uuid;
  v_treasurer_assignment_id uuid;
  v_expected_adjunct_exists boolean;
  v_new_president_is_member boolean;
  v_current_president_is_active boolean;
  v_board_composition_is_active boolean;
  v_report_count integer;
begin
  select c.organization_id, c.status, c.opened_by_account_id
    into v_organization_id, v_cycle_status, v_opened_by_account_id
  from public.organization_board_change_cycles c
  where c.id = new.cycle_id;

  if not found or v_cycle_status <> 'awaiting_confirmation' then
    raise exception 'Reports can only be added to an open board-change cycle'
      using errcode = '23514';
  end if;

  select a.account_id into v_current_president_account_id
  from public.organization_office_assignments a
  where a.organization_id = v_organization_id
    and a.office_code = 'president'
    and a.status = 'active';

  select exists (
    select 1 from public.organization_memberships m
    join public.user_accounts u on u.id = m.account_id
    where m.organization_id = v_organization_id
      and m.account_id = v_current_president_account_id
      and m.status = 'active'
      and u.status = 'active'
  ) into v_current_president_is_active;

  if v_current_president_account_id is null or not v_current_president_is_active then
    raise exception 'The organization has no active President with an active account and membership'
      using errcode = '23514';
  end if;

  select exists (
    select 1 from public.organization_memberships m
    join public.user_accounts u on u.id = m.account_id
    where m.organization_id = v_organization_id
      and m.account_id = new.new_president_account_id
      and m.status = 'active'
      and u.status = 'active'
  ) into v_new_president_is_member;

  if not v_new_president_is_member then
    raise exception 'The declared new President must have an active organization membership and account'
      using errcode = '23514';
  end if;

  -- A board snapshot has a fixed schema. Every statutory officeholder in the
  -- proposed composition must be an active account with active membership.
  if pg_catalog.jsonb_typeof(new.board_composition) <> 'object' then
    raise exception 'The board composition must be a JSON object'
      using errcode = '23514';
  end if;

  if pg_catalog.jsonb_object_length(new.board_composition) <> 5
    or not (new.board_composition ?& array[
      'president_account_id',
      'secretary_account_id',
      'treasurer_account_id',
      'it_manager_account_id',
      'vice_president_account_id'
    ])
    or pg_catalog.jsonb_typeof(new.board_composition -> 'president_account_id') <> 'string'
    or pg_catalog.jsonb_typeof(new.board_composition -> 'secretary_account_id') <> 'string'
    or pg_catalog.jsonb_typeof(new.board_composition -> 'treasurer_account_id') <> 'string'
    or pg_catalog.jsonb_typeof(new.board_composition -> 'it_manager_account_id') <> 'string'
    or pg_catalog.jsonb_typeof(new.board_composition -> 'vice_president_account_id') not in ('string', 'null')
    or (new.board_composition ->> 'president_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (new.board_composition ->> 'secretary_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (new.board_composition ->> 'treasurer_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (new.board_composition ->> 'it_manager_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or (
      new.board_composition ->> 'vice_president_account_id' is not null
      and (new.board_composition ->> 'vice_president_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    )
  then
    raise exception 'The board composition must contain the five documented account fields with valid UUID values'
      using errcode = '23514';
  end if;

  if (new.board_composition ->> 'president_account_id')::uuid <> new.new_president_account_id
    or (new.board_composition ->> 'president_account_id')::uuid = (new.board_composition ->> 'treasurer_account_id')::uuid
    or (new.board_composition ->> 'president_account_id')::uuid = (new.board_composition ->> 'it_manager_account_id')::uuid
  then
    raise exception 'The declared President must match the board snapshot and cannot also be Treasurer or IT Manager'
      using errcode = '23514';
  end if;

  select not exists (
    select 1
    from (values
      ((new.board_composition ->> 'president_account_id')::uuid),
      ((new.board_composition ->> 'secretary_account_id')::uuid),
      ((new.board_composition ->> 'treasurer_account_id')::uuid),
      ((new.board_composition ->> 'it_manager_account_id')::uuid),
      (nullif(new.board_composition ->> 'vice_president_account_id', '')::uuid)
    ) as proposed(account_id)
    where proposed.account_id is not null
      and not exists (
        select 1
        from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = v_organization_id
         and m.status = 'active'
        where u.id = proposed.account_id
          and u.status = 'active'
      )
  ) into v_board_composition_is_active;

  if not v_board_composition_is_active then
    raise exception 'Every person in the proposed board composition must have an active account and organization membership'
      using errcode = '23514';
  end if;

  select count(*) into v_report_count
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count >= 2 then
    raise exception 'A board-change cycle accepts exactly two independent reports'
      using errcode = '23514';
  end if;

  if new.reporter_role = 'president' then
    if new.reporter_account_id <> v_current_president_account_id
      or new.reporter_account_id <> v_opened_by_account_id
    then
      raise exception 'The first board-change report must come from the active President who opened the cycle'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if v_report_count <> 1 then
    raise exception 'The President must submit the first report'
      using errcode = '23514';
  end if;

  select a.id, a.account_id
    into v_secretary_assignment_id, v_secretary_account_id
  from public.organization_office_assignments a
  where a.organization_id = v_organization_id
    and a.office_code = 'secretary'
    and a.status = 'active';

  if v_secretary_account_id is null then
    raise exception 'No active Secretary is recorded; central review is required'
      using errcode = '23514';
  end if;

  if v_secretary_account_id <> v_current_president_account_id then
    if new.reporter_role <> 'secretary'
      or new.reporter_account_id <> v_secretary_account_id
      or not exists (
        select 1 from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = v_organization_id
         and m.status = 'active'
        where u.id = v_secretary_account_id
          and u.status = 'active'
      )
    then
      raise exception 'The independent second report must come from the active Secretary'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- President and Secretary are the same person. Use the first staffed and
  -- active alternative in the order approved by the organization:
  -- Secretary Adjunct, Treasurer, then Treasurer Adjunct.
  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    where d.organization_id = v_organization_id
      and d.titular_assignment_id = v_secretary_assignment_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'secretary_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        where d.organization_id = v_organization_id
          and d.titular_assignment_id = v_secretary_assignment_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'The second report must come from an active Secretary Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select a.id, a.account_id
    into v_treasurer_assignment_id, v_treasurer_account_id
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id
  join public.organization_memberships m
    on m.organization_id = a.organization_id
   and m.account_id = a.account_id
   and m.status = 'active'
  where a.organization_id = v_organization_id
    and a.office_code = 'treasurer'
    and a.status = 'active'
    and u.status = 'active';

  if v_treasurer_account_id is not null then
    if new.reporter_role <> 'treasurer'
      or new.reporter_account_id <> v_treasurer_account_id
    then
      raise exception 'No active Secretary Adjunct is available; the second report must come from the Treasurer'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    join public.organization_office_assignments t
      on t.id = d.titular_assignment_id
     and t.office_code = 'treasurer'
     and t.status = 'active'
    where d.organization_id = v_organization_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'treasurer_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        join public.organization_office_assignments t
          on t.id = d.titular_assignment_id
         and t.office_code = 'treasurer'
         and t.status = 'active'
        where d.organization_id = v_organization_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'No active Treasurer is available; the second report must come from a Treasurer Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  raise exception 'No eligible independent second reporter is available; central review is required'
    using errcode = '23514';
end;
$$;

revoke all on function app_private.validate_organization_board_change_report()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_validate
before insert on public.organization_board_change_reports
for each row execute function app_private.validate_organization_board_change_report();

create function app_private.prevent_organization_board_change_report_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change reports are immutable and cannot be updated or deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_report_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_reject_mutation
before update or delete on public.organization_board_change_reports
for each row execute function app_private.prevent_organization_board_change_report_mutation();

create function app_private.validate_organization_board_change_cycle_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_report_count integer;
  v_reports_match boolean;
  v_confirmed_payload_matches boolean;
begin
  if old.status <> 'awaiting_confirmation'
    or new.status not in ('confirmed', 'divergent')
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.opened_by_account_id is distinct from old.opened_by_account_id
    or new.opened_at is distinct from old.opened_at
  then
    raise exception 'A board-change cycle can only transition once from awaiting confirmation to a terminal state'
      using errcode = '55000';
  end if;

  select count(*), count(distinct r.new_president_account_id) = 1
      and count(distinct r.board_composition) = 1,
      pg_catalog.bool_and(
        r.new_president_account_id = new.confirmed_president_account_id
        and r.board_composition = new.confirmed_board_composition
      )
    into v_report_count, v_reports_match, v_confirmed_payload_matches
  from public.organization_board_change_reports r
  where r.cycle_id = old.id;

  if v_report_count <> 2
    or (new.status = 'confirmed' and (not v_reports_match or not coalesce(v_confirmed_payload_matches, false)))
    or (new.status = 'divergent' and v_reports_match)
  then
    raise exception 'A board-change cycle can be confirmed or marked divergent only after two reports have been compared'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validate_organization_board_change_cycle_update()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_validate_update
before update on public.organization_board_change_cycles
for each row execute function app_private.validate_organization_board_change_cycle_update();

create function app_private.apply_confirmed_organization_board_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid := new.opened_by_account_id;
  v_end_reason text := 'Board composition confirmed after two independent reports';
begin
  if old.status <> 'awaiting_confirmation' or new.status <> 'confirmed' then
    raise exception 'Only a newly confirmed board-change cycle can apply statutory offices'
      using errcode = '55000';
  end if;

  -- Close dependent delegations before ending the statutory appointments they
  -- rely on. These closures are part of the same transaction as board approval.
  update public.organization_adjunct_activations a
  set ends_at = greatest(pg_catalog.clock_timestamp(), a.starts_at + interval '1 microsecond'),
      deactivated_by_account_id = v_actor_account_id,
      deactivation_reason = v_end_reason
  where a.ends_at is null
    and exists (
      select 1
      from public.organization_adjunct_delegations d
      join public.organization_office_assignments o
        on o.id = d.titular_assignment_id
      where d.id = a.delegation_id
        and d.organization_id = new.organization_id
        and d.status = 'active'
        and o.status = 'active'
    );

  update public.organization_adjunct_delegations d
  set status = 'ended',
      ended_on = greatest(current_date, d.assigned_on),
      ended_by_account_id = v_actor_account_id,
      end_reason = v_end_reason
  where d.organization_id = new.organization_id
    and d.status = 'active';

  update public.organization_presidential_delegations d
  set ends_at = greatest(pg_catalog.clock_timestamp(), d.starts_at + interval '1 microsecond'),
      ended_by_account_id = v_actor_account_id,
      end_reason = v_end_reason
  where d.organization_id = new.organization_id
    and d.ends_at is null;

  update public.organization_office_assignments a
  set status = 'ended',
      ended_on = greatest(current_date, a.assigned_on),
      ended_by_account_id = v_actor_account_id,
      end_reason = v_end_reason
  where a.organization_id = new.organization_id
    and a.status = 'active';

  insert into public.organization_office_assignments (
    organization_id, account_id, office_code, assigned_on, assigned_by_account_id
  )
  select new.organization_id, proposed.account_id, proposed.office_code,
         current_date, v_actor_account_id
  from (values
    ((new.confirmed_board_composition ->> 'president_account_id')::uuid, 'president'::text),
    ((new.confirmed_board_composition ->> 'secretary_account_id')::uuid, 'secretary'::text),
    ((new.confirmed_board_composition ->> 'treasurer_account_id')::uuid, 'treasurer'::text),
    ((new.confirmed_board_composition ->> 'it_manager_account_id')::uuid, 'it_manager'::text),
    (nullif(new.confirmed_board_composition ->> 'vice_president_account_id', '')::uuid, 'vice_president'::text)
  ) as proposed(account_id, office_code)
  where proposed.account_id is not null;

  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, details
  ) values (
    new.id,
    'board_assignments_applied',
    v_actor_account_id,
    pg_catalog.jsonb_build_object(
      'president_account_id', new.confirmed_president_account_id,
      'statutory_offices_applied', 4
        + case when new.confirmed_board_composition ->> 'vice_president_account_id' is null then 0 else 1 end
    )
  );

  return new;
end;
$;

revoke all on function app_private.apply_confirmed_organization_board_change()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_apply_confirmed_board
after update of status on public.organization_board_change_cycles
for each row
when (old.status = 'awaiting_confirmation' and new.status = 'confirmed')
execute function app_private.apply_confirmed_organization_board_change();

create function app_private.prevent_organization_board_change_cycle_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change cycles cannot be deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_cycle_delete()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_reject_delete
before delete on public.organization_board_change_cycles
for each row execute function app_private.prevent_organization_board_change_cycle_delete();

create function app_private.prevent_organization_board_change_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_events_reject_row_mutation
before update or delete on public.organization_board_change_events
for each row execute function app_private.prevent_organization_board_change_event_mutation();

create trigger organization_board_change_events_reject_truncate
before truncate on public.organization_board_change_events
for each statement execute function app_private.prevent_organization_board_change_event_mutation();

create function app_private.record_organization_board_change_cycle_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, details
  ) values (
    new.id, 'cycle_opened', new.opened_by_account_id,
    pg_catalog.jsonb_build_object('organization_id', new.organization_id)
  );
  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_cycle_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_record_event
after insert on public.organization_board_change_cycles
for each row execute function app_private.record_organization_board_change_cycle_event();

create function app_private.record_organization_board_change_report_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_count integer;
  v_president_account_id uuid;
  v_president_composition jsonb;
  v_second_account_id uuid;
  v_second_composition jsonb;
  v_event_type text;
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, report_id, details
  ) values (
    new.cycle_id, 'report_received', new.reporter_account_id, new.id,
    pg_catalog.jsonb_build_object('reporter_role', new.reporter_role)
  );

  select count(*) into v_report_count
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count = 2 then
    select r.new_president_account_id, r.board_composition
      into v_president_account_id, v_president_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role = 'president';

    select r.new_president_account_id, r.board_composition
      into v_second_account_id, v_second_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role <> 'president';

    if v_president_account_id = v_second_account_id
      and v_president_composition = v_second_composition
    then
      update public.organization_board_change_cycles
      set status = 'confirmed',
          confirmed_at = pg_catalog.clock_timestamp(),
          confirmed_president_account_id = v_president_account_id,
          confirmed_board_composition = v_president_composition
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_matched';
    else
      update public.organization_board_change_cycles
      set status = 'divergent'
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_diverged';
    end if;

    insert into public.organization_board_change_events (
      cycle_id, event_type, actor_account_id, report_id, details
    ) values (
      new.cycle_id, v_event_type, new.reporter_account_id, new.id,
      pg_catalog.jsonb_build_object(
        'reports_received', v_report_count,
        'composition_match', v_event_type = 'reports_matched'
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_report_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_record_event
after insert on public.organization_board_change_reports
for each row execute function app_private.record_organization_board_change_report_event();

alter table public.organization_board_change_cycles enable row level security;
alter table public.organization_board_change_cycles force row level security;
alter table public.organization_board_change_reports enable row level security;
alter table public.organization_board_change_reports force row level security;
alter table public.organization_board_change_events enable row level security;
alter table public.organization_board_change_events force row level security;

revoke all on table public.organization_board_change_cycles,
  public.organization_board_change_reports,
  public.organization_board_change_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_board_change_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert on table public.organization_board_change_cycles to service_role;
grant select, insert on table public.organization_board_change_reports to service_role;
grant select, insert on table public.organization_board_change_events to service_role;
grant usage, select on sequence public.organization_board_change_events_id_seq to service_role;


-- Narrow authenticated RPCs derive the reporter identity from the session.
-- The client cannot choose an actor account or forge a source channel.
create function public.open_organization_board_change_cycle(
  p_organization_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_cycle_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_cycles (
    organization_id, opened_by_account_id
  ) values (
    p_organization_id, v_actor_account_id
  )
  returning id into v_cycle_id;

  return v_cycle_id;
end;
$;

create function public.submit_organization_board_change_report(
  p_cycle_id uuid,
  p_reporter_role text,
  p_new_president_account_id uuid,
  p_board_composition jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_report_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_reports (
    cycle_id, reporter_role, reporter_account_id,
    new_president_account_id, board_composition, source_channel
  ) values (
    p_cycle_id, p_reporter_role, v_actor_account_id,
    p_new_president_account_id, p_board_composition, 'secure_space'
  )
  returning id into v_report_id;

  return v_report_id;
end;
$;

revoke all on function public.open_organization_board_change_cycle(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.open_organization_board_change_cycle(uuid)
  to authenticated;
grant execute on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  to authenticated;

commit;

    or (new.board_composition ->> 'secretary_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count >= 2 then
    raise exception 'A board-change cycle accepts exactly two independent reports'
      using errcode = '23514';
  end if;

  if new.reporter_role = 'president' then
    if new.reporter_account_id <> v_current_president_account_id
      or new.reporter_account_id <> v_opened_by_account_id
    then
      raise exception 'The first board-change report must come from the active President who opened the cycle'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if v_report_count <> 1 then
    raise exception 'The President must submit the first report'
      using errcode = '23514';
  end if;

  select a.id, a.account_id
    into v_secretary_assignment_id, v_secretary_account_id
  from public.organization_office_assignments a
  where a.organization_id = v_organization_id
    and a.office_code = 'secretary'
    and a.status = 'active';

  if v_secretary_account_id is null then
    raise exception 'No active Secretary is recorded; central review is required'
      using errcode = '23514';
  end if;

  if v_secretary_account_id <> v_current_president_account_id then
    if new.reporter_role <> 'secretary'
      or new.reporter_account_id <> v_secretary_account_id
      or not exists (
        select 1 from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = v_organization_id
         and m.status = 'active'
        where u.id = v_secretary_account_id
          and u.status = 'active'
      )
    then
      raise exception 'The independent second report must come from the active Secretary'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- President and Secretary are the same person. Use the first staffed and
  -- active alternative in the order approved by the organization:
  -- Secretary Adjunct, Treasurer, then Treasurer Adjunct.
  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    where d.organization_id = v_organization_id
      and d.titular_assignment_id = v_secretary_assignment_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'secretary_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        where d.organization_id = v_organization_id
          and d.titular_assignment_id = v_secretary_assignment_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'The second report must come from an active Secretary Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select a.id, a.account_id
    into v_treasurer_assignment_id, v_treasurer_account_id
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id
  join public.organization_memberships m
    on m.organization_id = a.organization_id
   and m.account_id = a.account_id
   and m.status = 'active'
  where a.organization_id = v_organization_id
    and a.office_code = 'treasurer'
    and a.status = 'active'
    and u.status = 'active';

  if v_treasurer_account_id is not null then
    if new.reporter_role <> 'treasurer'
      or new.reporter_account_id <> v_treasurer_account_id
    then
      raise exception 'No active Secretary Adjunct is available; the second report must come from the Treasurer'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    join public.organization_office_assignments t
      on t.id = d.titular_assignment_id
     and t.office_code = 'treasurer'
     and t.status = 'active'
    where d.organization_id = v_organization_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'treasurer_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        join public.organization_office_assignments t
          on t.id = d.titular_assignment_id
         and t.office_code = 'treasurer'
         and t.status = 'active'
        where d.organization_id = v_organization_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'No active Treasurer is available; the second report must come from a Treasurer Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  raise exception 'No eligible independent second reporter is available; central review is required'
    using errcode = '23514';
end;
$$;

revoke all on function app_private.validate_organization_board_change_report()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_validate
before insert on public.organization_board_change_reports
for each row execute function app_private.validate_organization_board_change_report();

create function app_private.prevent_organization_board_change_report_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change reports are immutable and cannot be updated or deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_report_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_reject_mutation
before update or delete on public.organization_board_change_reports
for each row execute function app_private.prevent_organization_board_change_report_mutation();

create function app_private.validate_organization_board_change_cycle_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_report_count integer;
  v_reports_match boolean;
  v_confirmed_payload_matches boolean;
begin
  if old.status <> 'awaiting_confirmation'
    or new.status not in ('confirmed', 'divergent')
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.opened_by_account_id is distinct from old.opened_by_account_id
    or new.opened_at is distinct from old.opened_at
  then
    raise exception 'A board-change cycle can only transition once from awaiting confirmation to a terminal state'
      using errcode = '55000';
  end if;

  select count(*), count(distinct r.new_president_account_id) = 1
      and count(distinct r.board_composition) = 1,
      pg_catalog.bool_and(
        r.new_president_account_id = new.confirmed_president_account_id
        and r.board_composition = new.confirmed_board_composition
      )
    into v_report_count, v_reports_match, v_confirmed_payload_matches
  from public.organization_board_change_reports r
  where r.cycle_id = old.id;

  if v_report_count <> 2
    or (new.status = 'confirmed' and (not v_reports_match or not coalesce(v_confirmed_payload_matches, false)))
    or (new.status = 'divergent' and v_reports_match)
  then
    raise exception 'A board-change cycle can be confirmed or marked divergent only after two reports have been compared'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validate_organization_board_change_cycle_update()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_validate_update
before update on public.organization_board_change_cycles
for each row execute function app_private.validate_organization_board_change_cycle_update();

create function app_private.prevent_organization_board_change_cycle_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change cycles cannot be deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_cycle_delete()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_reject_delete
before delete on public.organization_board_change_cycles
for each row execute function app_private.prevent_organization_board_change_cycle_delete();

create function app_private.prevent_organization_board_change_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_events_reject_row_mutation
before update or delete on public.organization_board_change_events
for each row execute function app_private.prevent_organization_board_change_event_mutation();

create trigger organization_board_change_events_reject_truncate
before truncate on public.organization_board_change_events
for each statement execute function app_private.prevent_organization_board_change_event_mutation();

create function app_private.record_organization_board_change_cycle_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, details
  ) values (
    new.id, 'cycle_opened', new.opened_by_account_id,
    pg_catalog.jsonb_build_object('organization_id', new.organization_id)
  );
  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_cycle_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_record_event
after insert on public.organization_board_change_cycles
for each row execute function app_private.record_organization_board_change_cycle_event();

create function app_private.record_organization_board_change_report_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_count integer;
  v_president_account_id uuid;
  v_president_composition jsonb;
  v_second_account_id uuid;
  v_second_composition jsonb;
  v_event_type text;
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, report_id, details
  ) values (
    new.cycle_id, 'report_received', new.reporter_account_id, new.id,
    pg_catalog.jsonb_build_object('reporter_role', new.reporter_role)
  );

  select count(*) into v_report_count
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count = 2 then
    select r.new_president_account_id, r.board_composition
      into v_president_account_id, v_president_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role = 'president';

    select r.new_president_account_id, r.board_composition
      into v_second_account_id, v_second_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role <> 'president';

    if v_president_account_id = v_second_account_id
      and v_president_composition = v_second_composition
    then
      update public.organization_board_change_cycles
      set status = 'confirmed',
          confirmed_at = pg_catalog.clock_timestamp(),
          confirmed_president_account_id = v_president_account_id,
          confirmed_board_composition = v_president_composition
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_matched';
    else
      update public.organization_board_change_cycles
      set status = 'divergent'
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_diverged';
    end if;

    insert into public.organization_board_change_events (
      cycle_id, event_type, actor_account_id, report_id, details
    ) values (
      new.cycle_id, v_event_type, new.reporter_account_id, new.id,
      pg_catalog.jsonb_build_object(
        'reports_received', v_report_count,
        'composition_match', v_event_type = 'reports_matched'
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_report_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_record_event
after insert on public.organization_board_change_reports
for each row execute function app_private.record_organization_board_change_report_event();

alter table public.organization_board_change_cycles enable row level security;
alter table public.organization_board_change_cycles force row level security;
alter table public.organization_board_change_reports enable row level security;
alter table public.organization_board_change_reports force row level security;
alter table public.organization_board_change_events enable row level security;
alter table public.organization_board_change_events force row level security;

revoke all on table public.organization_board_change_cycles,
  public.organization_board_change_reports,
  public.organization_board_change_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_board_change_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert on table public.organization_board_change_cycles to service_role;
grant select, insert on table public.organization_board_change_reports to service_role;
grant select, insert on table public.organization_board_change_events to service_role;
grant usage, select on sequence public.organization_board_change_events_id_seq to service_role;


-- Narrow authenticated RPCs derive the reporter identity from the session.
-- The client cannot choose an actor account or forge a source channel.
create function public.open_organization_board_change_cycle(
  p_organization_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_cycle_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_cycles (
    organization_id, opened_by_account_id
  ) values (
    p_organization_id, v_actor_account_id
  )
  returning id into v_cycle_id;

  return v_cycle_id;
end;
$;

create function public.submit_organization_board_change_report(
  p_cycle_id uuid,
  p_reporter_role text,
  p_new_president_account_id uuid,
  p_board_composition jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_report_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_reports (
    cycle_id, reporter_role, reporter_account_id,
    new_president_account_id, board_composition, source_channel
  ) values (
    p_cycle_id, p_reporter_role, v_actor_account_id,
    p_new_president_account_id, p_board_composition, 'secure_space'
  )
  returning id into v_report_id;

  return v_report_id;
end;
$;

revoke all on function public.open_organization_board_change_cycle(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.open_organization_board_change_cycle(uuid)
  to authenticated;
grant execute on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  to authenticated;

commit;

    or (new.board_composition ->> 'treasurer_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count >= 2 then
    raise exception 'A board-change cycle accepts exactly two independent reports'
      using errcode = '23514';
  end if;

  if new.reporter_role = 'president' then
    if new.reporter_account_id <> v_current_president_account_id
      or new.reporter_account_id <> v_opened_by_account_id
    then
      raise exception 'The first board-change report must come from the active President who opened the cycle'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if v_report_count <> 1 then
    raise exception 'The President must submit the first report'
      using errcode = '23514';
  end if;

  select a.id, a.account_id
    into v_secretary_assignment_id, v_secretary_account_id
  from public.organization_office_assignments a
  where a.organization_id = v_organization_id
    and a.office_code = 'secretary'
    and a.status = 'active';

  if v_secretary_account_id is null then
    raise exception 'No active Secretary is recorded; central review is required'
      using errcode = '23514';
  end if;

  if v_secretary_account_id <> v_current_president_account_id then
    if new.reporter_role <> 'secretary'
      or new.reporter_account_id <> v_secretary_account_id
      or not exists (
        select 1 from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = v_organization_id
         and m.status = 'active'
        where u.id = v_secretary_account_id
          and u.status = 'active'
      )
    then
      raise exception 'The independent second report must come from the active Secretary'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- President and Secretary are the same person. Use the first staffed and
  -- active alternative in the order approved by the organization:
  -- Secretary Adjunct, Treasurer, then Treasurer Adjunct.
  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    where d.organization_id = v_organization_id
      and d.titular_assignment_id = v_secretary_assignment_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'secretary_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        where d.organization_id = v_organization_id
          and d.titular_assignment_id = v_secretary_assignment_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'The second report must come from an active Secretary Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select a.id, a.account_id
    into v_treasurer_assignment_id, v_treasurer_account_id
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id
  join public.organization_memberships m
    on m.organization_id = a.organization_id
   and m.account_id = a.account_id
   and m.status = 'active'
  where a.organization_id = v_organization_id
    and a.office_code = 'treasurer'
    and a.status = 'active'
    and u.status = 'active';

  if v_treasurer_account_id is not null then
    if new.reporter_role <> 'treasurer'
      or new.reporter_account_id <> v_treasurer_account_id
    then
      raise exception 'No active Secretary Adjunct is available; the second report must come from the Treasurer'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    join public.organization_office_assignments t
      on t.id = d.titular_assignment_id
     and t.office_code = 'treasurer'
     and t.status = 'active'
    where d.organization_id = v_organization_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'treasurer_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        join public.organization_office_assignments t
          on t.id = d.titular_assignment_id
         and t.office_code = 'treasurer'
         and t.status = 'active'
        where d.organization_id = v_organization_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'No active Treasurer is available; the second report must come from a Treasurer Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  raise exception 'No eligible independent second reporter is available; central review is required'
    using errcode = '23514';
end;
$$;

revoke all on function app_private.validate_organization_board_change_report()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_validate
before insert on public.organization_board_change_reports
for each row execute function app_private.validate_organization_board_change_report();

create function app_private.prevent_organization_board_change_report_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change reports are immutable and cannot be updated or deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_report_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_reject_mutation
before update or delete on public.organization_board_change_reports
for each row execute function app_private.prevent_organization_board_change_report_mutation();

create function app_private.validate_organization_board_change_cycle_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_report_count integer;
  v_reports_match boolean;
  v_confirmed_payload_matches boolean;
begin
  if old.status <> 'awaiting_confirmation'
    or new.status not in ('confirmed', 'divergent')
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.opened_by_account_id is distinct from old.opened_by_account_id
    or new.opened_at is distinct from old.opened_at
  then
    raise exception 'A board-change cycle can only transition once from awaiting confirmation to a terminal state'
      using errcode = '55000';
  end if;

  select count(*), count(distinct r.new_president_account_id) = 1
      and count(distinct r.board_composition) = 1,
      pg_catalog.bool_and(
        r.new_president_account_id = new.confirmed_president_account_id
        and r.board_composition = new.confirmed_board_composition
      )
    into v_report_count, v_reports_match, v_confirmed_payload_matches
  from public.organization_board_change_reports r
  where r.cycle_id = old.id;

  if v_report_count <> 2
    or (new.status = 'confirmed' and (not v_reports_match or not coalesce(v_confirmed_payload_matches, false)))
    or (new.status = 'divergent' and v_reports_match)
  then
    raise exception 'A board-change cycle can be confirmed or marked divergent only after two reports have been compared'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validate_organization_board_change_cycle_update()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_validate_update
before update on public.organization_board_change_cycles
for each row execute function app_private.validate_organization_board_change_cycle_update();

create function app_private.prevent_organization_board_change_cycle_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change cycles cannot be deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_cycle_delete()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_reject_delete
before delete on public.organization_board_change_cycles
for each row execute function app_private.prevent_organization_board_change_cycle_delete();

create function app_private.prevent_organization_board_change_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_events_reject_row_mutation
before update or delete on public.organization_board_change_events
for each row execute function app_private.prevent_organization_board_change_event_mutation();

create trigger organization_board_change_events_reject_truncate
before truncate on public.organization_board_change_events
for each statement execute function app_private.prevent_organization_board_change_event_mutation();

create function app_private.record_organization_board_change_cycle_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, details
  ) values (
    new.id, 'cycle_opened', new.opened_by_account_id,
    pg_catalog.jsonb_build_object('organization_id', new.organization_id)
  );
  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_cycle_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_record_event
after insert on public.organization_board_change_cycles
for each row execute function app_private.record_organization_board_change_cycle_event();

create function app_private.record_organization_board_change_report_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_count integer;
  v_president_account_id uuid;
  v_president_composition jsonb;
  v_second_account_id uuid;
  v_second_composition jsonb;
  v_event_type text;
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, report_id, details
  ) values (
    new.cycle_id, 'report_received', new.reporter_account_id, new.id,
    pg_catalog.jsonb_build_object('reporter_role', new.reporter_role)
  );

  select count(*) into v_report_count
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count = 2 then
    select r.new_president_account_id, r.board_composition
      into v_president_account_id, v_president_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role = 'president';

    select r.new_president_account_id, r.board_composition
      into v_second_account_id, v_second_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role <> 'president';

    if v_president_account_id = v_second_account_id
      and v_president_composition = v_second_composition
    then
      update public.organization_board_change_cycles
      set status = 'confirmed',
          confirmed_at = pg_catalog.clock_timestamp(),
          confirmed_president_account_id = v_president_account_id,
          confirmed_board_composition = v_president_composition
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_matched';
    else
      update public.organization_board_change_cycles
      set status = 'divergent'
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_diverged';
    end if;

    insert into public.organization_board_change_events (
      cycle_id, event_type, actor_account_id, report_id, details
    ) values (
      new.cycle_id, v_event_type, new.reporter_account_id, new.id,
      pg_catalog.jsonb_build_object(
        'reports_received', v_report_count,
        'composition_match', v_event_type = 'reports_matched'
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_report_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_record_event
after insert on public.organization_board_change_reports
for each row execute function app_private.record_organization_board_change_report_event();

alter table public.organization_board_change_cycles enable row level security;
alter table public.organization_board_change_cycles force row level security;
alter table public.organization_board_change_reports enable row level security;
alter table public.organization_board_change_reports force row level security;
alter table public.organization_board_change_events enable row level security;
alter table public.organization_board_change_events force row level security;

revoke all on table public.organization_board_change_cycles,
  public.organization_board_change_reports,
  public.organization_board_change_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_board_change_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert on table public.organization_board_change_cycles to service_role;
grant select, insert on table public.organization_board_change_reports to service_role;
grant select, insert on table public.organization_board_change_events to service_role;
grant usage, select on sequence public.organization_board_change_events_id_seq to service_role;


-- Narrow authenticated RPCs derive the reporter identity from the session.
-- The client cannot choose an actor account or forge a source channel.
create function public.open_organization_board_change_cycle(
  p_organization_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_cycle_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_cycles (
    organization_id, opened_by_account_id
  ) values (
    p_organization_id, v_actor_account_id
  )
  returning id into v_cycle_id;

  return v_cycle_id;
end;
$;

create function public.submit_organization_board_change_report(
  p_cycle_id uuid,
  p_reporter_role text,
  p_new_president_account_id uuid,
  p_board_composition jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_report_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_reports (
    cycle_id, reporter_role, reporter_account_id,
    new_president_account_id, board_composition, source_channel
  ) values (
    p_cycle_id, p_reporter_role, v_actor_account_id,
    p_new_president_account_id, p_board_composition, 'secure_space'
  )
  returning id into v_report_id;

  return v_report_id;
end;
$;

revoke all on function public.open_organization_board_change_cycle(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.open_organization_board_change_cycle(uuid)
  to authenticated;
grant execute on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  to authenticated;

commit;

    or (new.board_composition ->> 'it_manager_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count >= 2 then
    raise exception 'A board-change cycle accepts exactly two independent reports'
      using errcode = '23514';
  end if;

  if new.reporter_role = 'president' then
    if new.reporter_account_id <> v_current_president_account_id
      or new.reporter_account_id <> v_opened_by_account_id
    then
      raise exception 'The first board-change report must come from the active President who opened the cycle'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if v_report_count <> 1 then
    raise exception 'The President must submit the first report'
      using errcode = '23514';
  end if;

  select a.id, a.account_id
    into v_secretary_assignment_id, v_secretary_account_id
  from public.organization_office_assignments a
  where a.organization_id = v_organization_id
    and a.office_code = 'secretary'
    and a.status = 'active';

  if v_secretary_account_id is null then
    raise exception 'No active Secretary is recorded; central review is required'
      using errcode = '23514';
  end if;

  if v_secretary_account_id <> v_current_president_account_id then
    if new.reporter_role <> 'secretary'
      or new.reporter_account_id <> v_secretary_account_id
      or not exists (
        select 1 from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = v_organization_id
         and m.status = 'active'
        where u.id = v_secretary_account_id
          and u.status = 'active'
      )
    then
      raise exception 'The independent second report must come from the active Secretary'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- President and Secretary are the same person. Use the first staffed and
  -- active alternative in the order approved by the organization:
  -- Secretary Adjunct, Treasurer, then Treasurer Adjunct.
  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    where d.organization_id = v_organization_id
      and d.titular_assignment_id = v_secretary_assignment_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'secretary_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        where d.organization_id = v_organization_id
          and d.titular_assignment_id = v_secretary_assignment_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'The second report must come from an active Secretary Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select a.id, a.account_id
    into v_treasurer_assignment_id, v_treasurer_account_id
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id
  join public.organization_memberships m
    on m.organization_id = a.organization_id
   and m.account_id = a.account_id
   and m.status = 'active'
  where a.organization_id = v_organization_id
    and a.office_code = 'treasurer'
    and a.status = 'active'
    and u.status = 'active';

  if v_treasurer_account_id is not null then
    if new.reporter_role <> 'treasurer'
      or new.reporter_account_id <> v_treasurer_account_id
    then
      raise exception 'No active Secretary Adjunct is available; the second report must come from the Treasurer'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    join public.organization_office_assignments t
      on t.id = d.titular_assignment_id
     and t.office_code = 'treasurer'
     and t.status = 'active'
    where d.organization_id = v_organization_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'treasurer_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        join public.organization_office_assignments t
          on t.id = d.titular_assignment_id
         and t.office_code = 'treasurer'
         and t.status = 'active'
        where d.organization_id = v_organization_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'No active Treasurer is available; the second report must come from a Treasurer Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  raise exception 'No eligible independent second reporter is available; central review is required'
    using errcode = '23514';
end;
$$;

revoke all on function app_private.validate_organization_board_change_report()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_validate
before insert on public.organization_board_change_reports
for each row execute function app_private.validate_organization_board_change_report();

create function app_private.prevent_organization_board_change_report_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change reports are immutable and cannot be updated or deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_report_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_reject_mutation
before update or delete on public.organization_board_change_reports
for each row execute function app_private.prevent_organization_board_change_report_mutation();

create function app_private.validate_organization_board_change_cycle_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_report_count integer;
  v_reports_match boolean;
  v_confirmed_payload_matches boolean;
begin
  if old.status <> 'awaiting_confirmation'
    or new.status not in ('confirmed', 'divergent')
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.opened_by_account_id is distinct from old.opened_by_account_id
    or new.opened_at is distinct from old.opened_at
  then
    raise exception 'A board-change cycle can only transition once from awaiting confirmation to a terminal state'
      using errcode = '55000';
  end if;

  select count(*), count(distinct r.new_president_account_id) = 1
      and count(distinct r.board_composition) = 1,
      pg_catalog.bool_and(
        r.new_president_account_id = new.confirmed_president_account_id
        and r.board_composition = new.confirmed_board_composition
      )
    into v_report_count, v_reports_match, v_confirmed_payload_matches
  from public.organization_board_change_reports r
  where r.cycle_id = old.id;

  if v_report_count <> 2
    or (new.status = 'confirmed' and (not v_reports_match or not coalesce(v_confirmed_payload_matches, false)))
    or (new.status = 'divergent' and v_reports_match)
  then
    raise exception 'A board-change cycle can be confirmed or marked divergent only after two reports have been compared'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validate_organization_board_change_cycle_update()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_validate_update
before update on public.organization_board_change_cycles
for each row execute function app_private.validate_organization_board_change_cycle_update();

create function app_private.prevent_organization_board_change_cycle_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change cycles cannot be deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_cycle_delete()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_reject_delete
before delete on public.organization_board_change_cycles
for each row execute function app_private.prevent_organization_board_change_cycle_delete();

create function app_private.prevent_organization_board_change_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_events_reject_row_mutation
before update or delete on public.organization_board_change_events
for each row execute function app_private.prevent_organization_board_change_event_mutation();

create trigger organization_board_change_events_reject_truncate
before truncate on public.organization_board_change_events
for each statement execute function app_private.prevent_organization_board_change_event_mutation();

create function app_private.record_organization_board_change_cycle_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, details
  ) values (
    new.id, 'cycle_opened', new.opened_by_account_id,
    pg_catalog.jsonb_build_object('organization_id', new.organization_id)
  );
  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_cycle_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_record_event
after insert on public.organization_board_change_cycles
for each row execute function app_private.record_organization_board_change_cycle_event();

create function app_private.record_organization_board_change_report_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_count integer;
  v_president_account_id uuid;
  v_president_composition jsonb;
  v_second_account_id uuid;
  v_second_composition jsonb;
  v_event_type text;
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, report_id, details
  ) values (
    new.cycle_id, 'report_received', new.reporter_account_id, new.id,
    pg_catalog.jsonb_build_object('reporter_role', new.reporter_role)
  );

  select count(*) into v_report_count
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count = 2 then
    select r.new_president_account_id, r.board_composition
      into v_president_account_id, v_president_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role = 'president';

    select r.new_president_account_id, r.board_composition
      into v_second_account_id, v_second_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role <> 'president';

    if v_president_account_id = v_second_account_id
      and v_president_composition = v_second_composition
    then
      update public.organization_board_change_cycles
      set status = 'confirmed',
          confirmed_at = pg_catalog.clock_timestamp(),
          confirmed_president_account_id = v_president_account_id,
          confirmed_board_composition = v_president_composition
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_matched';
    else
      update public.organization_board_change_cycles
      set status = 'divergent'
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_diverged';
    end if;

    insert into public.organization_board_change_events (
      cycle_id, event_type, actor_account_id, report_id, details
    ) values (
      new.cycle_id, v_event_type, new.reporter_account_id, new.id,
      pg_catalog.jsonb_build_object(
        'reports_received', v_report_count,
        'composition_match', v_event_type = 'reports_matched'
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_report_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_record_event
after insert on public.organization_board_change_reports
for each row execute function app_private.record_organization_board_change_report_event();

alter table public.organization_board_change_cycles enable row level security;
alter table public.organization_board_change_cycles force row level security;
alter table public.organization_board_change_reports enable row level security;
alter table public.organization_board_change_reports force row level security;
alter table public.organization_board_change_events enable row level security;
alter table public.organization_board_change_events force row level security;

revoke all on table public.organization_board_change_cycles,
  public.organization_board_change_reports,
  public.organization_board_change_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_board_change_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert on table public.organization_board_change_cycles to service_role;
grant select, insert on table public.organization_board_change_reports to service_role;
grant select, insert on table public.organization_board_change_events to service_role;
grant usage, select on sequence public.organization_board_change_events_id_seq to service_role;


-- Narrow authenticated RPCs derive the reporter identity from the session.
-- The client cannot choose an actor account or forge a source channel.
create function public.open_organization_board_change_cycle(
  p_organization_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_cycle_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_cycles (
    organization_id, opened_by_account_id
  ) values (
    p_organization_id, v_actor_account_id
  )
  returning id into v_cycle_id;

  return v_cycle_id;
end;
$;

create function public.submit_organization_board_change_report(
  p_cycle_id uuid,
  p_reporter_role text,
  p_new_president_account_id uuid,
  p_board_composition jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_report_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_reports (
    cycle_id, reporter_role, reporter_account_id,
    new_president_account_id, board_composition, source_channel
  ) values (
    p_cycle_id, p_reporter_role, v_actor_account_id,
    p_new_president_account_id, p_board_composition, 'secure_space'
  )
  returning id into v_report_id;

  return v_report_id;
end;
$;

revoke all on function public.open_organization_board_change_cycle(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.open_organization_board_change_cycle(uuid)
  to authenticated;
grant execute on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  to authenticated;

commit;

    or (
      new.board_composition ->> 'vice_president_account_id' is not null
      and (new.board_composition ->> 'vice_president_account_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count >= 2 then
    raise exception 'A board-change cycle accepts exactly two independent reports'
      using errcode = '23514';
  end if;

  if new.reporter_role = 'president' then
    if new.reporter_account_id <> v_current_president_account_id
      or new.reporter_account_id <> v_opened_by_account_id
    then
      raise exception 'The first board-change report must come from the active President who opened the cycle'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if v_report_count <> 1 then
    raise exception 'The President must submit the first report'
      using errcode = '23514';
  end if;

  select a.id, a.account_id
    into v_secretary_assignment_id, v_secretary_account_id
  from public.organization_office_assignments a
  where a.organization_id = v_organization_id
    and a.office_code = 'secretary'
    and a.status = 'active';

  if v_secretary_account_id is null then
    raise exception 'No active Secretary is recorded; central review is required'
      using errcode = '23514';
  end if;

  if v_secretary_account_id <> v_current_president_account_id then
    if new.reporter_role <> 'secretary'
      or new.reporter_account_id <> v_secretary_account_id
      or not exists (
        select 1 from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = v_organization_id
         and m.status = 'active'
        where u.id = v_secretary_account_id
          and u.status = 'active'
      )
    then
      raise exception 'The independent second report must come from the active Secretary'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- President and Secretary are the same person. Use the first staffed and
  -- active alternative in the order approved by the organization:
  -- Secretary Adjunct, Treasurer, then Treasurer Adjunct.
  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    where d.organization_id = v_organization_id
      and d.titular_assignment_id = v_secretary_assignment_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'secretary_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        where d.organization_id = v_organization_id
          and d.titular_assignment_id = v_secretary_assignment_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'The second report must come from an active Secretary Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select a.id, a.account_id
    into v_treasurer_assignment_id, v_treasurer_account_id
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id
  join public.organization_memberships m
    on m.organization_id = a.organization_id
   and m.account_id = a.account_id
   and m.status = 'active'
  where a.organization_id = v_organization_id
    and a.office_code = 'treasurer'
    and a.status = 'active'
    and u.status = 'active';

  if v_treasurer_account_id is not null then
    if new.reporter_role <> 'treasurer'
      or new.reporter_account_id <> v_treasurer_account_id
    then
      raise exception 'No active Secretary Adjunct is available; the second report must come from the Treasurer'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    join public.organization_office_assignments t
      on t.id = d.titular_assignment_id
     and t.office_code = 'treasurer'
     and t.status = 'active'
    where d.organization_id = v_organization_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'treasurer_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        join public.organization_office_assignments t
          on t.id = d.titular_assignment_id
         and t.office_code = 'treasurer'
         and t.status = 'active'
        where d.organization_id = v_organization_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'No active Treasurer is available; the second report must come from a Treasurer Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  raise exception 'No eligible independent second reporter is available; central review is required'
    using errcode = '23514';
end;
$$;

revoke all on function app_private.validate_organization_board_change_report()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_validate
before insert on public.organization_board_change_reports
for each row execute function app_private.validate_organization_board_change_report();

create function app_private.prevent_organization_board_change_report_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change reports are immutable and cannot be updated or deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_report_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_reject_mutation
before update or delete on public.organization_board_change_reports
for each row execute function app_private.prevent_organization_board_change_report_mutation();

create function app_private.validate_organization_board_change_cycle_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_report_count integer;
  v_reports_match boolean;
  v_confirmed_payload_matches boolean;
begin
  if old.status <> 'awaiting_confirmation'
    or new.status not in ('confirmed', 'divergent')
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.opened_by_account_id is distinct from old.opened_by_account_id
    or new.opened_at is distinct from old.opened_at
  then
    raise exception 'A board-change cycle can only transition once from awaiting confirmation to a terminal state'
      using errcode = '55000';
  end if;

  select count(*), count(distinct r.new_president_account_id) = 1
      and count(distinct r.board_composition) = 1,
      pg_catalog.bool_and(
        r.new_president_account_id = new.confirmed_president_account_id
        and r.board_composition = new.confirmed_board_composition
      )
    into v_report_count, v_reports_match, v_confirmed_payload_matches
  from public.organization_board_change_reports r
  where r.cycle_id = old.id;

  if v_report_count <> 2
    or (new.status = 'confirmed' and (not v_reports_match or not coalesce(v_confirmed_payload_matches, false)))
    or (new.status = 'divergent' and v_reports_match)
  then
    raise exception 'A board-change cycle can be confirmed or marked divergent only after two reports have been compared'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validate_organization_board_change_cycle_update()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_validate_update
before update on public.organization_board_change_cycles
for each row execute function app_private.validate_organization_board_change_cycle_update();

create function app_private.prevent_organization_board_change_cycle_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change cycles cannot be deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_cycle_delete()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_reject_delete
before delete on public.organization_board_change_cycles
for each row execute function app_private.prevent_organization_board_change_cycle_delete();

create function app_private.prevent_organization_board_change_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_events_reject_row_mutation
before update or delete on public.organization_board_change_events
for each row execute function app_private.prevent_organization_board_change_event_mutation();

create trigger organization_board_change_events_reject_truncate
before truncate on public.organization_board_change_events
for each statement execute function app_private.prevent_organization_board_change_event_mutation();

create function app_private.record_organization_board_change_cycle_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, details
  ) values (
    new.id, 'cycle_opened', new.opened_by_account_id,
    pg_catalog.jsonb_build_object('organization_id', new.organization_id)
  );
  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_cycle_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_record_event
after insert on public.organization_board_change_cycles
for each row execute function app_private.record_organization_board_change_cycle_event();

create function app_private.record_organization_board_change_report_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_count integer;
  v_president_account_id uuid;
  v_president_composition jsonb;
  v_second_account_id uuid;
  v_second_composition jsonb;
  v_event_type text;
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, report_id, details
  ) values (
    new.cycle_id, 'report_received', new.reporter_account_id, new.id,
    pg_catalog.jsonb_build_object('reporter_role', new.reporter_role)
  );

  select count(*) into v_report_count
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count = 2 then
    select r.new_president_account_id, r.board_composition
      into v_president_account_id, v_president_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role = 'president';

    select r.new_president_account_id, r.board_composition
      into v_second_account_id, v_second_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role <> 'president';

    if v_president_account_id = v_second_account_id
      and v_president_composition = v_second_composition
    then
      update public.organization_board_change_cycles
      set status = 'confirmed',
          confirmed_at = pg_catalog.clock_timestamp(),
          confirmed_president_account_id = v_president_account_id,
          confirmed_board_composition = v_president_composition
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_matched';
    else
      update public.organization_board_change_cycles
      set status = 'divergent'
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_diverged';
    end if;

    insert into public.organization_board_change_events (
      cycle_id, event_type, actor_account_id, report_id, details
    ) values (
      new.cycle_id, v_event_type, new.reporter_account_id, new.id,
      pg_catalog.jsonb_build_object(
        'reports_received', v_report_count,
        'composition_match', v_event_type = 'reports_matched'
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_report_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_record_event
after insert on public.organization_board_change_reports
for each row execute function app_private.record_organization_board_change_report_event();

alter table public.organization_board_change_cycles enable row level security;
alter table public.organization_board_change_cycles force row level security;
alter table public.organization_board_change_reports enable row level security;
alter table public.organization_board_change_reports force row level security;
alter table public.organization_board_change_events enable row level security;
alter table public.organization_board_change_events force row level security;

revoke all on table public.organization_board_change_cycles,
  public.organization_board_change_reports,
  public.organization_board_change_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_board_change_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert on table public.organization_board_change_cycles to service_role;
grant select, insert on table public.organization_board_change_reports to service_role;
grant select, insert on table public.organization_board_change_events to service_role;
grant usage, select on sequence public.organization_board_change_events_id_seq to service_role;


-- Narrow authenticated RPCs derive the reporter identity from the session.
-- The client cannot choose an actor account or forge a source channel.
create function public.open_organization_board_change_cycle(
  p_organization_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_cycle_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_cycles (
    organization_id, opened_by_account_id
  ) values (
    p_organization_id, v_actor_account_id
  )
  returning id into v_cycle_id;

  return v_cycle_id;
end;
$;

create function public.submit_organization_board_change_report(
  p_cycle_id uuid,
  p_reporter_role text,
  p_new_president_account_id uuid,
  p_board_composition jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_report_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_reports (
    cycle_id, reporter_role, reporter_account_id,
    new_president_account_id, board_composition, source_channel
  ) values (
    p_cycle_id, p_reporter_role, v_actor_account_id,
    p_new_president_account_id, p_board_composition, 'secure_space'
  )
  returning id into v_report_id;

  return v_report_id;
end;
$;

revoke all on function public.open_organization_board_change_cycle(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.open_organization_board_change_cycle(uuid)
  to authenticated;
grant execute on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  to authenticated;

commit;

    )
  then
    raise exception 'The board composition must contain the five documented account fields with valid UUID values'
      using errcode = '23514';
  end if;

  if (new.board_composition ->> 'president_account_id')::uuid <> new.new_president_account_id
    or (new.board_composition ->> 'president_account_id')::uuid = (new.board_composition ->> 'treasurer_account_id')::uuid
    or (new.board_composition ->> 'president_account_id')::uuid = (new.board_composition ->> 'it_manager_account_id')::uuid
  then
    raise exception 'The declared President must match the board snapshot and cannot also be Treasurer or IT Manager'
      using errcode = '23514';
  end if;

  select not exists (
    select 1
    from (values
      ((new.board_composition ->> 'president_account_id')::uuid),
      ((new.board_composition ->> 'secretary_account_id')::uuid),
      ((new.board_composition ->> 'treasurer_account_id')::uuid),
      ((new.board_composition ->> 'it_manager_account_id')::uuid),
      (nullif(new.board_composition ->> 'vice_president_account_id', '')::uuid)
    ) as proposed(account_id)
    where proposed.account_id is not null
      and not exists (
        select 1
        from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = v_organization_id
         and m.status = 'active'
        where u.id = proposed.account_id
          and u.status = 'active'
      )
  ) into v_board_composition_is_active;

  if not v_board_composition_is_active then
    raise exception 'Every person in the proposed board composition must have an active account and organization membership'
      using errcode = '23514';
  end if;

  select count(*) into v_report_count
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count >= 2 then
    raise exception 'A board-change cycle accepts exactly two independent reports'
      using errcode = '23514';
  end if;

  if new.reporter_role = 'president' then
    if new.reporter_account_id <> v_current_president_account_id
      or new.reporter_account_id <> v_opened_by_account_id
    then
      raise exception 'The first board-change report must come from the active President who opened the cycle'
        using errcode = '23514';
    end if;
    return new;
  end if;

  if v_report_count <> 1 then
    raise exception 'The President must submit the first report'
      using errcode = '23514';
  end if;

  select a.id, a.account_id
    into v_secretary_assignment_id, v_secretary_account_id
  from public.organization_office_assignments a
  where a.organization_id = v_organization_id
    and a.office_code = 'secretary'
    and a.status = 'active';

  if v_secretary_account_id is null then
    raise exception 'No active Secretary is recorded; central review is required'
      using errcode = '23514';
  end if;

  if v_secretary_account_id <> v_current_president_account_id then
    if new.reporter_role <> 'secretary'
      or new.reporter_account_id <> v_secretary_account_id
      or not exists (
        select 1 from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = v_organization_id
         and m.status = 'active'
        where u.id = v_secretary_account_id
          and u.status = 'active'
      )
    then
      raise exception 'The independent second report must come from the active Secretary'
        using errcode = '23514';
    end if;
    return new;
  end if;

  -- President and Secretary are the same person. Use the first staffed and
  -- active alternative in the order approved by the organization:
  -- Secretary Adjunct, Treasurer, then Treasurer Adjunct.
  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    where d.organization_id = v_organization_id
      and d.titular_assignment_id = v_secretary_assignment_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'secretary_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        where d.organization_id = v_organization_id
          and d.titular_assignment_id = v_secretary_assignment_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'The second report must come from an active Secretary Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select a.id, a.account_id
    into v_treasurer_assignment_id, v_treasurer_account_id
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id
  join public.organization_memberships m
    on m.organization_id = a.organization_id
   and m.account_id = a.account_id
   and m.status = 'active'
  where a.organization_id = v_organization_id
    and a.office_code = 'treasurer'
    and a.status = 'active'
    and u.status = 'active';

  if v_treasurer_account_id is not null then
    if new.reporter_role <> 'treasurer'
      or new.reporter_account_id <> v_treasurer_account_id
    then
      raise exception 'No active Secretary Adjunct is available; the second report must come from the Treasurer'
        using errcode = '23514';
    end if;
    return new;
  end if;

  select exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.user_accounts u on u.id = d.adjunct_account_id
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
    join public.organization_office_assignments t
      on t.id = d.titular_assignment_id
     and t.office_code = 'treasurer'
     and t.status = 'active'
    where d.organization_id = v_organization_id
      and d.status = 'active'
      and u.status = 'active'
  ) into v_expected_adjunct_exists;

  if v_expected_adjunct_exists then
    if new.reporter_role <> 'treasurer_adjunct'
      or not exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.user_accounts u on u.id = d.adjunct_account_id
        join public.organization_memberships m
          on m.organization_id = d.organization_id
         and m.account_id = d.adjunct_account_id
         and m.status = 'active'
        join public.organization_office_assignments t
          on t.id = d.titular_assignment_id
         and t.office_code = 'treasurer'
         and t.status = 'active'
        where d.organization_id = v_organization_id
          and d.adjunct_account_id = new.reporter_account_id
          and d.status = 'active'
          and u.status = 'active'
      )
    then
      raise exception 'No active Treasurer is available; the second report must come from a Treasurer Adjunct'
        using errcode = '23514';
    end if;
    return new;
  end if;

  raise exception 'No eligible independent second reporter is available; central review is required'
    using errcode = '23514';
end;
$$;

revoke all on function app_private.validate_organization_board_change_report()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_validate
before insert on public.organization_board_change_reports
for each row execute function app_private.validate_organization_board_change_report();

create function app_private.prevent_organization_board_change_report_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change reports are immutable and cannot be updated or deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_report_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_reject_mutation
before update or delete on public.organization_board_change_reports
for each row execute function app_private.prevent_organization_board_change_report_mutation();

create function app_private.validate_organization_board_change_cycle_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_report_count integer;
  v_reports_match boolean;
  v_confirmed_payload_matches boolean;
begin
  if old.status <> 'awaiting_confirmation'
    or new.status not in ('confirmed', 'divergent')
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.opened_by_account_id is distinct from old.opened_by_account_id
    or new.opened_at is distinct from old.opened_at
  then
    raise exception 'A board-change cycle can only transition once from awaiting confirmation to a terminal state'
      using errcode = '55000';
  end if;

  select count(*), count(distinct r.new_president_account_id) = 1
      and count(distinct r.board_composition) = 1,
      pg_catalog.bool_and(
        r.new_president_account_id = new.confirmed_president_account_id
        and r.board_composition = new.confirmed_board_composition
      )
    into v_report_count, v_reports_match, v_confirmed_payload_matches
  from public.organization_board_change_reports r
  where r.cycle_id = old.id;

  if v_report_count <> 2
    or (new.status = 'confirmed' and (not v_reports_match or not coalesce(v_confirmed_payload_matches, false)))
    or (new.status = 'divergent' and v_reports_match)
  then
    raise exception 'A board-change cycle can be confirmed or marked divergent only after two reports have been compared'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function app_private.validate_organization_board_change_cycle_update()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_validate_update
before update on public.organization_board_change_cycles
for each row execute function app_private.validate_organization_board_change_cycle_update();

create function app_private.prevent_organization_board_change_cycle_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change cycles cannot be deleted'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_cycle_delete()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_reject_delete
before delete on public.organization_board_change_cycles
for each row execute function app_private.prevent_organization_board_change_cycle_delete();

create function app_private.prevent_organization_board_change_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Board-change events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_board_change_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_events_reject_row_mutation
before update or delete on public.organization_board_change_events
for each row execute function app_private.prevent_organization_board_change_event_mutation();

create trigger organization_board_change_events_reject_truncate
before truncate on public.organization_board_change_events
for each statement execute function app_private.prevent_organization_board_change_event_mutation();

create function app_private.record_organization_board_change_cycle_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, details
  ) values (
    new.id, 'cycle_opened', new.opened_by_account_id,
    pg_catalog.jsonb_build_object('organization_id', new.organization_id)
  );
  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_cycle_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_record_event
after insert on public.organization_board_change_cycles
for each row execute function app_private.record_organization_board_change_cycle_event();

create function app_private.record_organization_board_change_report_event()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report_count integer;
  v_president_account_id uuid;
  v_president_composition jsonb;
  v_second_account_id uuid;
  v_second_composition jsonb;
  v_event_type text;
begin
  insert into public.organization_board_change_events (
    cycle_id, event_type, actor_account_id, report_id, details
  ) values (
    new.cycle_id, 'report_received', new.reporter_account_id, new.id,
    pg_catalog.jsonb_build_object('reporter_role', new.reporter_role)
  );

  select count(*) into v_report_count
  from public.organization_board_change_reports r
  where r.cycle_id = new.cycle_id;

  if v_report_count = 2 then
    select r.new_president_account_id, r.board_composition
      into v_president_account_id, v_president_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role = 'president';

    select r.new_president_account_id, r.board_composition
      into v_second_account_id, v_second_composition
    from public.organization_board_change_reports r
    where r.cycle_id = new.cycle_id
      and r.reporter_role <> 'president';

    if v_president_account_id = v_second_account_id
      and v_president_composition = v_second_composition
    then
      update public.organization_board_change_cycles
      set status = 'confirmed',
          confirmed_at = pg_catalog.clock_timestamp(),
          confirmed_president_account_id = v_president_account_id,
          confirmed_board_composition = v_president_composition
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_matched';
    else
      update public.organization_board_change_cycles
      set status = 'divergent'
      where id = new.cycle_id
        and status = 'awaiting_confirmation';
      v_event_type := 'reports_diverged';
    end if;

    insert into public.organization_board_change_events (
      cycle_id, event_type, actor_account_id, report_id, details
    ) values (
      new.cycle_id, v_event_type, new.reporter_account_id, new.id,
      pg_catalog.jsonb_build_object(
        'reports_received', v_report_count,
        'composition_match', v_event_type = 'reports_matched'
      )
    );
  end if;

  return new;
end;
$$;

revoke all on function app_private.record_organization_board_change_report_event()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_record_event
after insert on public.organization_board_change_reports
for each row execute function app_private.record_organization_board_change_report_event();

alter table public.organization_board_change_cycles enable row level security;
alter table public.organization_board_change_cycles force row level security;
alter table public.organization_board_change_reports enable row level security;
alter table public.organization_board_change_reports force row level security;
alter table public.organization_board_change_events enable row level security;
alter table public.organization_board_change_events force row level security;

revoke all on table public.organization_board_change_cycles,
  public.organization_board_change_reports,
  public.organization_board_change_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_board_change_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert on table public.organization_board_change_cycles to service_role;
grant select, insert on table public.organization_board_change_reports to service_role;
grant select, insert on table public.organization_board_change_events to service_role;
grant usage, select on sequence public.organization_board_change_events_id_seq to service_role;


-- Narrow authenticated RPCs derive the reporter identity from the session.
-- The client cannot choose an actor account or forge a source channel.
create function public.open_organization_board_change_cycle(
  p_organization_id uuid
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_cycle_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_cycles (
    organization_id, opened_by_account_id
  ) values (
    p_organization_id, v_actor_account_id
  )
  returning id into v_cycle_id;

  return v_cycle_id;
end;
$;

create function public.submit_organization_board_change_report(
  p_cycle_id uuid,
  p_reporter_role text,
  p_new_president_account_id uuid,
  p_board_composition jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor_account_id uuid;
  v_report_id uuid;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  insert into public.organization_board_change_reports (
    cycle_id, reporter_role, reporter_account_id,
    new_president_account_id, board_composition, source_channel
  ) values (
    p_cycle_id, p_reporter_role, v_actor_account_id,
    p_new_president_account_id, p_board_composition, 'secure_space'
  )
  returning id into v_report_id;

  return v_report_id;
end;
$;

revoke all on function public.open_organization_board_change_cycle(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  from public, anon, authenticated, service_role;

grant execute on function public.open_organization_board_change_cycle(uuid)
  to authenticated;
grant execute on function public.submit_organization_board_change_report(uuid, text, uuid, jsonb)
  to authenticated;

commit;
