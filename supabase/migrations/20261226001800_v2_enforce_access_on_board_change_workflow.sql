-- Archery Manager V2
-- Board-change cycle and report triggers must also require effective
-- Organization-space access, not only membership and office history.
begin;

create or replace function app_private.validate_organization_board_change_cycle()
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
    or not app_private.has_organization_member_space_access(new.organization_id,new.opened_by_account_id)
  then
    raise exception 'Only the active President can open a board-change cycle'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

create or replace function app_private.validate_organization_board_change_report()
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

  if not app_private.has_organization_member_space_access(v_organization_id,new.reporter_account_id) then
    raise exception 'The reporter must have effective access to this Organization space'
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

  -- The statutory composition payload remains deliberately generic. Its
  -- exact structure is not fixed until the statutory mandate model is defined.
  -- Both authorized reporters must submit the same non-empty JSON object.
  if pg_catalog.jsonb_typeof(new.board_composition) <> 'object'
    or new.board_composition = '{}'::jsonb
  then
    raise exception 'The board composition must be a non-empty JSON object'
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

comment on function app_private.validate_organization_board_change_cycle() is
  'Only the current President with effective Organization-space access may open a board-change cycle.';
comment on function app_private.validate_organization_board_change_report() is
  'A board-change reporter must hold effective access to the relevant Organization space in addition to the required independent officeholder role.';

commit;
