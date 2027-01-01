-- Archery Manager V2
-- President-controlled application responsibility nominations and revocations.
-- These are application permissions, not statutory board appointments.

begin;

-- Keep the manager-count predicate genuinely STABLE: statement_timestamp()
-- is stable within a statement, unlike clock_timestamp().
create or replace function app_private.organization_has_two_active_managers(
  p_organization_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with eligible_managers as (
    select a.account_id
    from public.organization_office_assignments a
    join public.organization_memberships m
      on m.organization_id = a.organization_id
     and m.account_id = a.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = a.account_id
     and u.status = 'active'
    where a.organization_id = p_organization_id
      and a.status = 'active'
      and a.assigned_on <= current_date
      and a.office_code in ('president', 'secretary', 'treasurer', 'it_manager')

    union

    select vp.account_id
    from public.organization_presidential_delegations d
    join public.organization_office_assignments vp
      on vp.id = d.vice_president_assignment_id
     and vp.organization_id = d.organization_id
     and vp.office_code = 'vice_president'
     and vp.status = 'active'
     and vp.assigned_on <= current_date
    join public.organization_memberships m
      on m.organization_id = vp.organization_id
     and m.account_id = vp.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = vp.account_id
     and u.status = 'active'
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
    join public.organization_office_assignments titular
      on titular.id = d.titular_assignment_id
     and titular.organization_id = d.organization_id
     and titular.status = 'active'
     and titular.assigned_on <= current_date
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = d.adjunct_account_id
     and u.status = 'active'
    where d.organization_id = p_organization_id
      and d.status = 'active'
      and d.assigned_on <= current_date
  )
  select pg_catalog.count(distinct account_id) >= 2
  from eligible_managers;
$$;

create function public.get_organization_responsibility_management(
  p_organization_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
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
    join public.organization_office_assignments a
      on a.organization_id = m.organization_id
     and a.account_id = m.account_id
     and a.office_code = 'president'
     and a.status = 'active'
     and a.assigned_on <= current_date
    where u.id = v_actor
      and u.status = 'active'
  ) then
    raise exception 'Only the active President may manage application responsibilities'
      using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'organization_id', o.id,
    'display_name', o.display_name,
    'verification_status', o.verification_status,
    'assignments', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'assignment_id', a.id,
          'account_id', a.account_id,
          'email', au.email,
          'office_code', a.office_code,
          'assigned_on', a.assigned_on
        ) order by a.office_code
      )
      from public.organization_office_assignments a
      join auth.users au on au.id = a.account_id
      where a.organization_id = o.id and a.status = 'active'
    ), '[]'::jsonb),
    'eligible_members', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'account_id', m.account_id,
          'email', au.email
        ) order by au.email
      )
      from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      join auth.users au on au.id = m.account_id
      where m.organization_id = o.id
        and m.status = 'active'
        and m.joined_on <= current_date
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

create function public.assign_organization_application_responsibility(
  p_organization_id uuid,
  p_account_id uuid,
  p_responsibility_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_assignment_id uuid;
  v_existing_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_responsibility_code is null or p_responsibility_code not in ('secretary', 'treasurer', 'it_manager', 'vice_president') then
    raise exception 'Only Secretary, Treasurer, IT manager or Vice-President can be nominated here'
      using errcode = '22023';
  end if;
  if p_account_id is null then
    raise exception 'A member account is required' using errcode = '22023';
  end if;

  perform 1 from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.organization_office_assignments p
      on p.organization_id = m.organization_id
     and p.account_id = m.account_id
     and p.office_code = 'president'
     and p.status = 'active'
     and p.assigned_on <= current_date
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'Only the active President may nominate application responsibilities'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    where u.id = p_account_id and u.status = 'active'
  ) then
    raise exception 'The nominated person must have an active personal account and active organization membership'
      using errcode = '23514';
  end if;

  select a.id into v_existing_id
  from public.organization_office_assignments a
  where a.organization_id = p_organization_id
    and a.office_code = p_responsibility_code
    and a.status = 'active'
  for update;

  if v_existing_id is not null then
    if exists (
      select 1 from public.organization_office_assignments a
      where a.id = v_existing_id and a.account_id = p_account_id
    ) then
      return v_existing_id;
    end if;

    update public.organization_office_assignments
    set status = 'ended',
        ended_on = current_date,
        ended_by_account_id = v_actor,
        end_reason = 'Responsabilité réattribuée par le Président'
    where id = v_existing_id;
  end if;

  insert into public.organization_office_assignments (
    organization_id, account_id, office_code, assigned_on, assigned_by_account_id
  ) values (
    p_organization_id, p_account_id, p_responsibility_code, current_date, v_actor
  )
  returning id into v_assignment_id;

  perform app_private.write_audit_event(
    v_actor,
    'organization.responsibility.assigned',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'assignment_id', v_assignment_id,
      'account_id', p_account_id,
      'responsibility_code', p_responsibility_code
    ),
    null
  );

  return v_assignment_id;
end;
$$;

create function public.end_organization_application_responsibility(
  p_organization_id uuid,
  p_assignment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_assignment public.organization_office_assignments%rowtype;
  v_reason text := pg_catalog.btrim(p_reason);
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'A reason of 3 to 500 characters is required'
      using errcode = '22023';
  end if;

  perform 1 from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.organization_office_assignments p
      on p.organization_id = m.organization_id
     and p.account_id = m.account_id
     and p.office_code = 'president'
     and p.status = 'active'
     and p.assigned_on <= current_date
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'Only the active President may revoke application responsibilities'
      using errcode = '42501';
  end if;

  select * into v_assignment
  from public.organization_office_assignments
  where id = p_assignment_id
    and organization_id = p_organization_id
    and status = 'active'
  for update;

  if not found then
    raise exception 'Active responsibility not found' using errcode = 'P0002';
  end if;
  if v_assignment.office_code = 'president' then
    raise exception 'The President cannot revoke their own President responsibility through this operation'
      using errcode = '42501';
  end if;

  update public.organization_office_assignments
  set status = 'ended',
      ended_on = current_date,
      ended_by_account_id = v_actor,
      end_reason = v_reason
  where id = p_assignment_id;

  perform app_private.write_audit_event(
    v_actor,
    'organization.responsibility.revoked',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'assignment_id', p_assignment_id,
      'account_id', v_assignment.account_id,
      'responsibility_code', v_assignment.office_code
    ),
    null
  );
end;
$$;

revoke all on function public.get_organization_responsibility_management(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.assign_organization_application_responsibility(uuid, uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function public.end_organization_application_responsibility(uuid, uuid, text)
  from public, anon, authenticated, service_role;

grant execute on function public.get_organization_responsibility_management(uuid)
  to authenticated;
grant execute on function public.assign_organization_application_responsibility(uuid, uuid, text)
  to authenticated;
grant execute on function public.end_organization_application_responsibility(uuid, uuid, text)
  to authenticated;

comment on function public.assign_organization_application_responsibility(uuid, uuid, text) is
  'President-only nomination of an active organization member to an application responsibility. Vice-President designation alone grants no presidential powers.';
comment on function public.end_organization_application_responsibility(uuid, uuid, text) is
  'President-only revocation of a non-President application responsibility. The verified-organization two-manager invariant is enforced at transaction end.';
comment on function public.get_organization_responsibility_management(uuid) is
  'Returns active application responsibilities and eligible active members only to the active President of the requested organization.';

commit;
