-- Archery Manager V2
-- Ignore future-dated officeholders/delegates when resolving independent
-- board-change reporters. A future Secretary is skipped in favor of the
-- next effective fallback rather than blocking the cycle.
begin;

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
    and a.status = 'active'
    and a.assigned_on <= current_date;

  if v_secretary_account_id is null then
    if exists (
      select 1 from public.organization_office_assignments future_secretary
      where future_secretary.organization_id = v_organization_id
        and future_secretary.office_code = 'secretary'
        and future_secretary.status = 'active'
        and future_secretary.assigned_on > current_date
    ) then
      -- A future appointment is not yet the independent reporter. Treat the
      -- Secretary role as unavailable and continue to the approved fallback.
      v_secretary_account_id := v_current_president_account_id;
    else
      raise exception 'No active Secretary is recorded; central review is required'
        using errcode = '23514';
    end if;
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
      and d.assigned_on <= current_date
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
          and d.assigned_on <= current_date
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
    and a.assigned_on <= current_date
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
      and d.assigned_on <= current_date
      and t.assigned_on <= current_date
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
          and d.assigned_on <= current_date
          and t.assigned_on <= current_date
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



create or replace function app_private.get_organization_board_change_cycle_unfiltered(
  p_organization_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_account_id uuid;
  v_cycle public.organization_board_change_cycles%rowtype;
  v_president_account_id uuid;
  v_secretary_account_id uuid;
  v_secretary_assignment_id uuid;
  v_treasurer_account_id uuid;
  v_secretary_adjunct_exists boolean := false;
  v_treasurer_adjunct_exists boolean := false;
  v_authorized boolean := false;
  v_required_reporter_role text;
  v_own_report jsonb;
  v_president_report_exists boolean := false;
begin
  v_actor_account_id := auth.uid();
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select c.* into v_cycle
  from public.organization_board_change_cycles c
  where c.organization_id = p_organization_id
  order by c.opened_at desc
  limit 1;

  if not found then
    -- Only the active application President may inspect an empty cycle state.
    if not exists (
      select 1
      from public.organization_office_assignments a
      join public.user_accounts u on u.id = a.account_id
      join public.organization_memberships m
        on m.account_id = a.account_id
       and m.organization_id = a.organization_id
       and m.status = 'active'
      where a.organization_id = p_organization_id
        and a.office_code = 'president'
        and a.status = 'active'
        and a.assigned_on <= current_date
        and a.account_id = v_actor_account_id
        and u.status = 'active'
    ) then
      raise exception 'You are not authorized to inspect this organization board-change state'
        using errcode = '42501';
    end if;
    return null;
  end if;

  if v_cycle.status = 'awaiting_confirmation' then
    select a.account_id into v_president_account_id
    from public.organization_office_assignments a
    where a.organization_id = p_organization_id
      and a.office_code = 'president'
      and a.status = 'active'
      and a.assigned_on <= current_date;

    if v_actor_account_id = v_cycle.opened_by_account_id
      and v_actor_account_id = v_president_account_id
      and exists (
        select 1
        from public.user_accounts u
        join public.organization_memberships m
          on m.account_id = u.id
         and m.organization_id = p_organization_id
         and m.status = 'active'
        where u.id = v_actor_account_id
          and u.status = 'active'
      )
    then
      v_authorized := true;
      v_required_reporter_role := 'president';
    else
      select a.id, a.account_id
        into v_secretary_assignment_id, v_secretary_account_id
      from public.organization_office_assignments a
      where a.organization_id = p_organization_id
        and a.office_code = 'secretary'
        and a.status = 'active'
        and a.assigned_on <= current_date;

      if v_secretary_account_id is null and exists (
        select 1 from public.organization_office_assignments future_secretary
        where future_secretary.organization_id = p_organization_id
          and future_secretary.office_code = 'secretary'
          and future_secretary.status = 'active'
          and future_secretary.assigned_on > current_date
      ) then
        -- Ignore a future Secretary and continue with the same fallback
        -- sequence used when the President also holds the Secretary role.
        v_secretary_account_id := v_president_account_id;
      end if;

      if v_secretary_account_id is not null
        and v_secretary_account_id <> v_president_account_id
      then
        if v_actor_account_id = v_secretary_account_id
          and exists (
            select 1
            from public.user_accounts u
            join public.organization_memberships m
              on m.account_id = u.id
             and m.organization_id = p_organization_id
             and m.status = 'active'
            where u.id = v_actor_account_id
              and u.status = 'active'
          )
        then
          v_authorized := true;
          v_required_reporter_role := 'secretary';
        end if;
      elsif v_secretary_account_id = v_president_account_id then
        select exists (
          select 1
          from public.organization_adjunct_delegations d
          join public.user_accounts u on u.id = d.adjunct_account_id
          join public.organization_memberships m
            on m.account_id = d.adjunct_account_id
           and m.organization_id = d.organization_id
           and m.status = 'active'
          where d.organization_id = p_organization_id
            and d.titular_assignment_id = v_secretary_assignment_id
            and d.status = 'active'
            and d.assigned_on <= current_date
            and u.status = 'active'
        ) into v_secretary_adjunct_exists;

        if v_secretary_adjunct_exists then
          if exists (
            select 1
            from public.organization_adjunct_delegations d
            join public.user_accounts u on u.id = d.adjunct_account_id
            join public.organization_memberships m
              on m.account_id = d.adjunct_account_id
             and m.organization_id = d.organization_id
             and m.status = 'active'
            where d.organization_id = p_organization_id
              and d.titular_assignment_id = v_secretary_assignment_id
              and d.adjunct_account_id = v_actor_account_id
              and d.status = 'active'
              and d.assigned_on <= current_date
              and u.status = 'active'
          )
          then
            v_authorized := true;
            v_required_reporter_role := 'secretary_adjunct';
          end if;
        else
          select a.account_id into v_treasurer_account_id
          from public.organization_office_assignments a
          join public.user_accounts u on u.id = a.account_id
          join public.organization_memberships m
            on m.account_id = a.account_id
           and m.organization_id = a.organization_id
           and m.status = 'active'
          where a.organization_id = p_organization_id
            and a.office_code = 'treasurer'
            and a.status = 'active'
            and a.assigned_on <= current_date
            and u.status = 'active';

          if v_treasurer_account_id is not null then
            if v_actor_account_id = v_treasurer_account_id then
              v_authorized := true;
              v_required_reporter_role := 'treasurer';
            end if;
          else
            select exists (
              select 1
              from public.organization_adjunct_delegations d
              join public.organization_office_assignments t
                on t.id = d.titular_assignment_id
               and t.office_code = 'treasurer'
               and t.status = 'active'
              join public.user_accounts u on u.id = d.adjunct_account_id
              join public.organization_memberships m
                on m.account_id = d.adjunct_account_id
               and m.organization_id = d.organization_id
               and m.status = 'active'
              where d.organization_id = p_organization_id
                and d.status = 'active'
                and d.assigned_on <= current_date
                and t.assigned_on <= current_date
                and u.status = 'active'
            ) into v_treasurer_adjunct_exists;

            if v_treasurer_adjunct_exists and exists (
              select 1
              from public.organization_adjunct_delegations d
              join public.organization_office_assignments t
                on t.id = d.titular_assignment_id
               and t.office_code = 'treasurer'
               and t.status = 'active'
              join public.user_accounts u on u.id = d.adjunct_account_id
              join public.organization_memberships m
                on m.account_id = d.adjunct_account_id
               and m.organization_id = d.organization_id
               and m.status = 'active'
              where d.organization_id = p_organization_id
                and d.adjunct_account_id = v_actor_account_id
                and d.status = 'active'
                and d.assigned_on <= current_date
                and t.assigned_on <= current_date
                and u.status = 'active'
            ) then
              v_authorized := true;
              v_required_reporter_role := 'treasurer_adjunct';
            end if;
          end if;
        end if;
      end if;
    end if;
  else
    v_authorized :=
      v_actor_account_id = v_cycle.opened_by_account_id
      or v_actor_account_id = v_cycle.confirmed_president_account_id
      or exists (
        select 1
        from public.organization_board_change_reports r
        where r.cycle_id = v_cycle.id
          and r.reporter_account_id = v_actor_account_id
      );
  end if;

  if not v_authorized then
    raise exception 'You are not an authorized participant in this board-change cycle'
      using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'reporter_role', r.reporter_role,
    'new_president_account_id', r.new_president_account_id,
    'board_composition', r.board_composition,
    'received_at', r.received_at
  ) into v_own_report
  from public.organization_board_change_reports r
  where r.cycle_id = v_cycle.id
    and r.reporter_account_id = v_actor_account_id;

  select exists (
    select 1
    from public.organization_board_change_reports r
    where r.cycle_id = v_cycle.id
      and r.reporter_role = 'president'
  ) into v_president_report_exists;

  return pg_catalog.jsonb_build_object(
    'id', v_cycle.id,
    'status', v_cycle.status,
    'opened_at', v_cycle.opened_at,
    'required_reporter_role', v_required_reporter_role,
    'can_submit', (
      v_cycle.status = 'awaiting_confirmation'
      and v_required_reporter_role is not null
      and v_own_report is null
      and (
        v_required_reporter_role = 'president'
        or v_president_report_exists
      )
    ),
    'own_report', v_own_report,
    'current_statutory_composition', coalesce((
      select c.composition
      from public.organization_statutory_board_compositions c
      where c.organization_id = p_organization_id
    ), pg_catalog.jsonb_build_object(
      'schemaVersion', 1,
      'offices', pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('id','president','label','Président','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','vice-president','label','Vice-président','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','secretary','label','Secrétaire','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','secretary-adjunct','label','Secrétaire adjoint','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','treasurer','label','Trésorier','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','treasurer-adjunct','label','Trésorier adjoint','holderAccountId',null,'source','template')
      )
    )),
    'eligible_members', coalesce((
      select pg_catalog.jsonb_agg(m.account_id order by m.account_id)
      from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      where m.organization_id = p_organization_id
        and m.status = 'active'
        and m.joined_on <= current_date
    ), '[]'::jsonb),
    'confirmed_at', case when v_cycle.status = 'confirmed' then v_cycle.confirmed_at else null end,
    'confirmed_president_account_id', case
      when v_cycle.status = 'confirmed' then v_cycle.confirmed_president_account_id
      else null
    end,
    'confirmed_board_composition', case
      when v_cycle.status = 'confirmed' then v_cycle.confirmed_board_composition
      else null
    end
  );
end;
$$;


commit;
