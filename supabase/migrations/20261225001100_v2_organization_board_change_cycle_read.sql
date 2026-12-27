-- Archery Manager V2
-- Lot 1 — private, participant-scoped read access to a board-change cycle.
--
-- The second reporter must not see the President's declaration before making
-- their own independent report. Each participant sees only their own report;
-- the matched snapshot becomes visible only after the cycle is confirmed.

begin;

create function public.get_organization_board_change_cycle(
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
    -- Do not let an unrelated authenticated account probe whether an entity
    -- has a pending governance cycle. Only its active President may query an
    -- empty cycle state and start the workflow.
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
      and a.status = 'active';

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
        and a.status = 'active';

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

revoke all on function public.get_organization_board_change_cycle(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_organization_board_change_cycle(uuid)
  to authenticated;

commit;
