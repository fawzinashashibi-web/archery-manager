-- Archery Manager V2 — Lot 1
-- Authenticated, organization-scoped management of Secretary and Treasurer adjuncts.
begin;

create function public.get_organization_adjunct_management(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_today date := (pg_catalog.statement_timestamp() at time zone 'Europe/Paris')::date;
  v_result jsonb;
  v_can_view boolean;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active') then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id, v_actor) then
    raise exception 'Current Organization space access is required' using errcode = '42501';
  end if;

  v_can_view := app_private.organization_actor_has_presidential_authority(p_organization_id)
    or exists (
      select 1
      from public.organization_office_assignments a
      join public.organization_memberships m
        on m.organization_id = a.organization_id and m.account_id = a.account_id
       and m.status = 'active' and m.joined_on <= v_today
      where a.organization_id = p_organization_id and a.account_id = v_actor
        and a.office_code in ('secretary', 'treasurer')
        and a.status = 'active' and a.assigned_on <= v_today
    )
    or exists (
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
          'can_manage_activation', titular.account_id = v_actor
            or app_private.organization_actor_has_presidential_authority(p_organization_id),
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
              'can_end', titular.account_id = v_actor
                or app_private.organization_actor_has_presidential_authority(p_organization_id)
            ) end
        ) order by titular.office_code
      )
      from public.organization_office_assignments titular
      join auth.users titular_user on titular_user.id = titular.account_id
      left join lateral (
        select d.*
        from public.organization_adjunct_delegations d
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
        and titular.status = 'active'
        and titular.assigned_on <= v_today
    ), '[]'::jsonb),
    'eligible_members', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('account_id', m.account_id, 'email', au.email)
        order by au.email
      )
      from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      join auth.users au on au.id = m.account_id
      where m.organization_id = o.id and m.status = 'active'
        and m.joined_on <= v_today and m.account_id <> v_actor
    ), '[]'::jsonb)
  )
  into v_result
  from public.organizations o
  where o.id = p_organization_id;

  if v_result is null then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;
  return v_result;
end;
$$;

create function public.appoint_organization_adjunct(
  p_organization_id uuid,
  p_titular_assignment_id uuid,
  p_adjunct_account_id uuid,
  p_task_label text,
  p_task_description text default null
)
returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_today date := (pg_catalog.statement_timestamp() at time zone 'Europe/Paris')::date;
  v_titular public.organization_office_assignments%rowtype;
  v_delegation_id uuid;
  v_label text := pg_catalog.btrim(p_task_label);
  v_description text := nullif(pg_catalog.btrim(p_task_description), '');
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if v_label is null or pg_catalog.char_length(v_label) not between 2 and 120
    or (v_description is not null and pg_catalog.char_length(v_description) > 1000) then
    raise exception 'A mission label of 2 to 120 characters and a description of at most 1000 characters are required'
      using errcode = '22023';
  end if;
  perform 1 from public.organizations where id = p_organization_id for update;
  if not found then raise exception 'Organization not found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active')
    or not app_private.has_organization_member_space_access(p_organization_id, v_actor) then
    raise exception 'An active account with current Organization access is required' using errcode = '42501';
  end if;

  select * into v_titular
  from public.organization_office_assignments
  where id = p_titular_assignment_id and organization_id = p_organization_id
    and office_code in ('secretary', 'treasurer') and status = 'active'
    and assigned_on <= v_today and account_id = v_actor
  for update;
  if not found then
    raise exception 'Only the active Secretary or Treasurer may appoint their own adjunct'
      using errcode = '42501';
  end if;
  if p_adjunct_account_id is null or p_adjunct_account_id = v_actor
    or not exists (
      select 1 from public.user_accounts u
      join public.organization_memberships m on m.account_id = u.id
      where u.id = p_adjunct_account_id and u.status = 'active'
        and m.organization_id = p_organization_id and m.status = 'active'
        and m.joined_on <= v_today
    ) then
    raise exception 'The adjunct must be another active member of this Organization with an active personal account'
      using errcode = '23514';
  end if;

  insert into public.organization_adjunct_delegations(
    organization_id, titular_assignment_id, adjunct_account_id,
    assigned_by_account_id, assigned_on
  ) values (
    p_organization_id, p_titular_assignment_id, p_adjunct_account_id,
    v_actor, v_today
  ) returning id into v_delegation_id;

  insert into public.organization_adjunct_tasks(delegation_id, task_label, task_description)
  values (v_delegation_id, v_label, v_description);

  perform app_private.write_audit_event(
    v_actor, 'organization.adjunct.appointed', 'organization', p_organization_id, 'success',
    pg_catalog.jsonb_build_object('delegation_id', v_delegation_id,
      'titular_assignment_id', p_titular_assignment_id,
      'adjunct_account_id', p_adjunct_account_id, 'task_label', v_label), null
  );
  return v_delegation_id;
end;
$$;

create function public.set_organization_adjunct_activation(
  p_organization_id uuid,
  p_delegation_id uuid,
  p_activate boolean,
  p_reason text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := pg_catalog.btrim(p_reason);
  v_delegation public.organization_adjunct_delegations%rowtype;
  v_is_titular boolean;
  v_is_presidential boolean;
  v_activation public.organization_adjunct_activations%rowtype;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'A reason of 3 to 500 characters is required' using errcode = '22023';
  end if;
  perform 1 from public.organizations where id = p_organization_id for update;
  if not found then raise exception 'Organization not found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active')
    or not app_private.has_organization_member_space_access(p_organization_id, v_actor) then
    raise exception 'An active account with current Organization access is required' using errcode = '42501';
  end if;

  select d.* into v_delegation
  from public.organization_adjunct_delegations d
  where d.id = p_delegation_id and d.organization_id = p_organization_id and d.status = 'active'
  for update;
  if not found then raise exception 'Active adjunct appointment not found' using errcode = 'P0002'; end if;

  select exists (
    select 1 from public.organization_office_assignments a
    where a.id = v_delegation.titular_assignment_id and a.organization_id = p_organization_id
      and a.account_id = v_actor and a.status = 'active'
      and a.assigned_on <= (pg_catalog.statement_timestamp() at time zone 'Europe/Paris')::date
  ) into v_is_titular;
  v_is_presidential := app_private.organization_actor_has_presidential_authority(p_organization_id);
  if not v_is_titular and not v_is_presidential then
    raise exception 'Only the titular or the President/delegated Vice-President may manage temporary activation'
      using errcode = '42501';
  end if;

  if p_activate then
    if exists (select 1 from public.organization_adjunct_activations a
      where a.delegation_id = p_delegation_id and a.ends_at is null) then
      raise exception 'This adjunct is already temporarily activated' using errcode = '23505';
    end if;
    insert into public.organization_adjunct_activations(
      delegation_id, activated_by_account_id, activation_reason, starts_at
    ) values (p_delegation_id, v_actor, v_reason, v_now);
    perform app_private.write_audit_event(
      v_actor, 'organization.adjunct.activated', 'organization', p_organization_id, 'success',
      pg_catalog.jsonb_build_object('delegation_id', p_delegation_id), null
    );
  else
    select * into v_activation
    from public.organization_adjunct_activations a
    where a.delegation_id = p_delegation_id and a.ends_at is null
    for update;
    if not found then raise exception 'No temporary activation is currently open' using errcode = 'P0002'; end if;
    update public.organization_adjunct_activations
    set ends_at = greatest(v_now, v_activation.starts_at + interval '1 microsecond'),
        deactivated_by_account_id = v_actor,
        deactivation_reason = v_reason
    where id = v_activation.id;
    perform app_private.write_audit_event(
      v_actor, 'organization.adjunct.deactivated', 'organization', p_organization_id, 'success',
      pg_catalog.jsonb_build_object('delegation_id', p_delegation_id,
        'activation_id', v_activation.id), null
    );
  end if;
end;
$$;

create function public.end_organization_adjunct_appointment(
  p_organization_id uuid,
  p_delegation_id uuid,
  p_reason text
)
returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := pg_catalog.btrim(p_reason);
  v_delegation public.organization_adjunct_delegations%rowtype;
  v_activation public.organization_adjunct_activations%rowtype;
  v_is_titular boolean;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'A reason of 3 to 500 characters is required' using errcode = '22023';
  end if;
  perform 1 from public.organizations where id = p_organization_id for update;
  if not found then raise exception 'Organization not found' using errcode = 'P0002'; end if;
  if not exists (select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active')
    or not app_private.has_organization_member_space_access(p_organization_id, v_actor) then
    raise exception 'An active account with current Organization access is required' using errcode = '42501';
  end if;
  select d.* into v_delegation
  from public.organization_adjunct_delegations d
  where d.id = p_delegation_id and d.organization_id = p_organization_id and d.status = 'active'
  for update;
  if not found then raise exception 'Active adjunct appointment not found' using errcode = 'P0002'; end if;

  select exists (
    select 1 from public.organization_office_assignments a
    where a.id = v_delegation.titular_assignment_id and a.organization_id = p_organization_id
      and a.account_id = v_actor and a.status = 'active'
  ) into v_is_titular;
  if not v_is_titular and not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the titular or the President/delegated Vice-President may end an adjunct appointment'
      using errcode = '42501';
  end if;

  select * into v_activation
  from public.organization_adjunct_activations a
  where a.delegation_id = p_delegation_id and a.ends_at is null
  for update;
  if found then
    update public.organization_adjunct_activations
    set ends_at = greatest(pg_catalog.clock_timestamp(), v_activation.starts_at + interval '1 microsecond'),
        deactivated_by_account_id = v_actor,
        deactivation_reason = v_reason
    where id = v_activation.id;
  end if;

  update public.organization_adjunct_delegations
  set status = 'ended',
      ended_on = (pg_catalog.statement_timestamp() at time zone 'Europe/Paris')::date,
      ended_by_account_id = v_actor,
      end_reason = v_reason
  where id = p_delegation_id;

  perform app_private.write_audit_event(
    v_actor, 'organization.adjunct.appointment_ended', 'organization', p_organization_id, 'success',
    pg_catalog.jsonb_build_object('delegation_id', p_delegation_id,
      'adjunct_account_id', v_delegation.adjunct_account_id), null
  );
end;
$$;

revoke all on function public.get_organization_adjunct_management(uuid) from public, anon, authenticated, service_role;
revoke all on function public.appoint_organization_adjunct(uuid,uuid,uuid,text,text) from public, anon, authenticated, service_role;
revoke all on function public.set_organization_adjunct_activation(uuid,uuid,boolean,text) from public, anon, authenticated, service_role;
revoke all on function public.end_organization_adjunct_appointment(uuid,uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.get_organization_adjunct_management(uuid) to authenticated;
grant execute on function public.appoint_organization_adjunct(uuid,uuid,uuid,text,text) to authenticated;
grant execute on function public.set_organization_adjunct_activation(uuid,uuid,boolean,text) to authenticated;
grant execute on function public.end_organization_adjunct_appointment(uuid,uuid,text) to authenticated;

comment on function public.get_organization_adjunct_management(uuid) is
  'Organization-scoped read access for the President, delegated Vice-President, active Secretary/Treasurer and appointed adjuncts. Exposes only adjunct governance data.';
comment on function public.appoint_organization_adjunct(uuid,uuid,uuid,text,text) is
  'Only the active Secretary or Treasurer may appoint their own single adjunct and define the recorded mission.';
comment on function public.set_organization_adjunct_activation(uuid,uuid,boolean,text) is
  'Explicit, reasoned temporary activation/deactivation by the titular or presidential authority; no automatic activation.';
comment on function public.end_organization_adjunct_appointment(uuid,uuid,text) is
  'Ends an adjunct appointment after closing any open activation; preserves the append-only activation event history.';

commit;
