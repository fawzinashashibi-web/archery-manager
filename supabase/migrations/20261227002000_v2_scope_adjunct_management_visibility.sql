-- Archery Manager V2 — Lot 1
-- Limit adjunct views to the user's own titular assignment/appointment.
-- The President and currently delegated Vice-President retain organization-wide oversight.
begin;

create or replace function public.get_organization_adjunct_management(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_today date := (pg_catalog.statement_timestamp() at time zone 'Europe/Paris')::date;
  v_result jsonb;
  v_is_presidential boolean;
  v_is_titular boolean;
  v_can_view boolean;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active') then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id, v_actor) then
    raise exception 'Current Organization space access is required' using errcode = '42501';
  end if;

  v_is_presidential := app_private.organization_actor_has_presidential_authority(p_organization_id);
  v_is_titular := exists (
    select 1
    from public.organization_office_assignments a
    join public.organization_memberships m
      on m.organization_id = a.organization_id and m.account_id = a.account_id
     and m.status = 'active' and m.joined_on <= v_today
    where a.organization_id = p_organization_id and a.account_id = v_actor
      and a.office_code in ('secretary', 'treasurer')
      and a.status = 'active' and a.assigned_on <= v_today
  );
  v_can_view := v_is_presidential or v_is_titular or exists (
    select 1
    from public.organization_adjunct_delegations d
    join public.organization_memberships m
      on m.organization_id = d.organization_id and m.account_id = d.adjunct_account_id
     and m.status = 'active' and m.joined_on <= v_today
    where d.organization_id = p_organization_id and d.adjunct_account_id = v_actor
      and d.status = 'active' and d.assigned_on <= v_today
  );
  if not v_can_view then
    raise exception 'Only the President, delegated Vice-President, active Secretary or Treasurer, or an appointed adjunct may consult adjunct management'
      using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'organization_id', o.id,
    'display_name', o.display_name,
    'assignments', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'assignment_id', titular.id,
          'office_code', titular.office_code,
          'titular_account_id', titular.account_id,
          'titular_email', titular_user.email,
          'assigned_on', titular.assigned_on,
          'can_appoint', titular.account_id = v_actor
            and titular.status = 'active' and titular.assigned_on <= v_today,
          'can_manage_activation', titular.account_id = v_actor or v_is_presidential,
          'delegation', case when delegation.id is null then null else
            pg_catalog.jsonb_build_object(
              'delegation_id', delegation.id,
              'adjunct_account_id', delegation.adjunct_account_id,
              'adjunct_email', adjunct_user.email,
              'assigned_on', delegation.assigned_on,
              'task_label', task.task_label,
              'task_description', task.task_description,
              'activation_id', activation.id,
              'activation_starts_at', activation.starts_at,
              'can_end', titular.account_id = v_actor or v_is_presidential
            ) end
        ) order by titular.office_code
      )
      from public.organization_office_assignments titular
      join auth.users titular_user on titular_user.id = titular.account_id
      left join lateral (
        select d.* from public.organization_adjunct_delegations d
        where d.titular_assignment_id = titular.id and d.status = 'active'
        order by d.created_at desc limit 1
      ) delegation on true
      left join auth.users adjunct_user on adjunct_user.id = delegation.adjunct_account_id
      left join lateral (
        select t.task_label, t.task_description
        from public.organization_adjunct_tasks t
        where t.delegation_id = delegation.id
        order by t.recorded_at limit 1
      ) task on true
      left join lateral (
        select a.id, a.starts_at
        from public.organization_adjunct_activations a
        where a.delegation_id = delegation.id and a.ends_at is null
          and a.starts_at <= pg_catalog.statement_timestamp()
        order by a.starts_at desc limit 1
      ) activation on true
      where titular.organization_id = o.id
        and titular.office_code in ('secretary', 'treasurer')
        and titular.status = 'active' and titular.assigned_on <= v_today
        and (
          v_is_presidential
          or titular.account_id = v_actor
          or delegation.adjunct_account_id = v_actor
        )
    ), '[]'::jsonb),
    'eligible_members', case when v_is_presidential or v_is_titular then coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('account_id', m.account_id, 'email', au.email)
        order by au.email
      )
      from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      join auth.users au on au.id = m.account_id
      where m.organization_id = o.id and m.status = 'active'
        and m.joined_on <= v_today and m.account_id <> v_actor
    ), '[]'::jsonb) else '[]'::jsonb end,
    'history', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'delegation_id', d.id,
          'office_code', titular.office_code,
          'adjunct_email', adjunct_user.email,
          'assigned_on', d.assigned_on,
          'status', d.status,
          'ended_on', d.ended_on,
          'end_reason', d.end_reason,
          'task_label', task.task_label,
          'activation_events', coalesce((
            select pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'event_type', e.event_type,
                'effective_at', e.effective_at,
                'reason', e.reason
              ) order by e.effective_at
            )
            from public.organization_temporary_activation_events e
            where e.activation_kind = 'adjunct' and e.activation_id = d.id
          ), '[]'::jsonb)
        ) order by d.created_at desc
      )
      from public.organization_adjunct_delegations d
      join public.organization_office_assignments titular
        on titular.id = d.titular_assignment_id and titular.organization_id = d.organization_id
      left join auth.users adjunct_user on adjunct_user.id = d.adjunct_account_id
      left join lateral (
        select t.task_label from public.organization_adjunct_tasks t
        where t.delegation_id = d.id order by t.recorded_at limit 1
      ) task on true
      where d.organization_id = o.id
        and (v_is_presidential or titular.account_id = v_actor or d.adjunct_account_id = v_actor)
    ), '[]'::jsonb)
  )
  into v_result
  from public.organizations o
  where o.id = p_organization_id;

  if v_result is null then raise exception 'Organization not found' using errcode = 'P0002'; end if;
  return v_result;
end;
$$;

comment on function public.get_organization_adjunct_management(uuid) is
  'Organization-wide view for presidential authority; Secretary, Treasurer and adjunct users see only their own office/appointment and its history. Eligible member identities are returned only to the President/delegated Vice-President or titular.';

commit;
