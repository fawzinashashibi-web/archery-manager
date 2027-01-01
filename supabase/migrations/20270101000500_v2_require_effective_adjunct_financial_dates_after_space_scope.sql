-- Archery Manager V2
-- Correct effective-date checks for activated adjunct financial permissions.
-- Space access, titular appointment and temporary activation remain required.
begin;

create or replace function app_private.has_organization_financial_permission(
  p_organization_id uuid,
  p_permission_code text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null
    or p_organization_id is null
    or not app_private.has_organization_member_space_access(p_organization_id, v_actor)
    or p_permission_code not in ('view', 'manage', 'collect', 'pay')
  then
    return false;
  end if;

  -- The President and a Vice-President with an active presidential
  -- delegation inherit the complete financial scope.
  if app_private.organization_actor_has_presidential_authority(p_organization_id) then
    return true;
  end if;

  -- The Treasurer has the complete financial scope. A Treasurer Adjunct
  -- receives the ordinary management scope only while explicitly activated;
  -- actual collection and payment remain reserved to the President/Treasurer.
  if p_permission_code in ('view', 'manage') and exists (
    select 1
    from public.organization_memberships m
    join public.user_accounts u
      on u.id = m.account_id and u.status = 'active'
    join public.organization_adjunct_delegations d
      on d.organization_id = m.organization_id
     and d.adjunct_account_id = m.account_id
     and d.status = 'active'
     and d.assigned_on <= current_date
    join public.organization_office_assignments titular
      on titular.id = d.titular_assignment_id
     and titular.organization_id = d.organization_id
     and titular.office_code = 'treasurer'
     and titular.status = 'active'
     and titular.assigned_on <= current_date
    join public.organization_adjunct_activations activation
      on activation.delegation_id = d.id
     and activation.starts_at <= pg_catalog.statement_timestamp()
     and activation.ends_at is null
    where m.organization_id = p_organization_id
      and m.account_id = v_actor
      and m.status = 'active'
      and m.joined_on <= current_date
  ) then
    return true;
  end if;

  -- Secretary and an explicitly activated Secretary Adjunct may consult
  -- financial information, but cannot create or change financial records.
  if p_permission_code = 'view' and (
    exists (
      select 1
      from public.organization_memberships m
      join public.user_accounts u
        on u.id = m.account_id and u.status = 'active'
      join public.organization_office_assignments secretary
        on secretary.organization_id = m.organization_id
       and secretary.account_id = m.account_id
       and secretary.office_code = 'secretary'
       and secretary.status = 'active'
       and secretary.assigned_on <= current_date
      where m.organization_id = p_organization_id
        and m.account_id = v_actor
        and m.status = 'active'
        and m.joined_on <= current_date
    )
    or exists (
      select 1
      from public.organization_memberships m
      join public.user_accounts u
        on u.id = m.account_id and u.status = 'active'
      join public.organization_adjunct_delegations d
        on d.organization_id = m.organization_id
       and d.adjunct_account_id = m.account_id
       and d.status = 'active'
       and d.assigned_on <= current_date
      join public.organization_office_assignments titular
        on titular.id = d.titular_assignment_id
       and titular.organization_id = d.organization_id
       and titular.office_code = 'secretary'
       and titular.status = 'active'
       and titular.assigned_on <= current_date
      join public.organization_adjunct_activations activation
        on activation.delegation_id = d.id
       and activation.starts_at <= pg_catalog.statement_timestamp()
       and activation.ends_at is null
      where m.organization_id = p_organization_id
        and m.account_id = v_actor
        and m.status = 'active'
        and m.joined_on <= current_date
    )
  ) then
    return true;
  end if;

  -- A direct Treasurer assignment may view, manage, collect and pay.
  if exists (
    select 1
    from public.organization_memberships m
    join public.user_accounts u
      on u.id = m.account_id and u.status = 'active'
    join public.organization_office_assignments treasurer
      on treasurer.organization_id = m.organization_id
     and treasurer.account_id = m.account_id
     and treasurer.office_code = 'treasurer'
     and treasurer.status = 'active'
     and treasurer.assigned_on <= current_date
    where m.organization_id = p_organization_id
      and m.account_id = v_actor
      and m.status = 'active'
      and m.joined_on <= current_date
  ) then
    return true;
  end if;

  return false;
end;
$$;

create or replace function app_private.has_organization_technical_permission(
  p_organization_id uuid,
  p_permission_code text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null
    or p_organization_id is null
    or not app_private.has_organization_member_space_access(p_organization_id, v_actor)
    or p_permission_code not in ('view', 'operate', 'configure', 'manage_access')
  then
    return false;
  end if;

  -- Presidential authority includes technical and access administration.
  if app_private.organization_actor_has_presidential_authority(p_organization_id) then
    return true;
  end if;

  -- The IT Manager may operate and configure the application, but does not
  -- independently grant, block or remove another person's entity access.
  if p_permission_code in ('view', 'operate', 'configure') and exists (
    select 1
    from public.organization_memberships m
    join public.user_accounts u
      on u.id = m.account_id and u.status = 'active'
    join public.organization_office_assignments it
      on it.organization_id = m.organization_id
     and it.account_id = m.account_id
     and it.office_code = 'it_manager'
     and it.status = 'active'
     and it.assigned_on <= current_date
    where m.organization_id = p_organization_id
      and m.account_id = v_actor
      and m.status = 'active'
      and m.joined_on <= current_date
  ) then
    return true;
  end if;

  return false;
end;
$$;

revoke all on function app_private.has_organization_financial_permission(uuid, text)
  from public, anon, authenticated, service_role;
revoke all on function app_private.has_organization_technical_permission(uuid, text)
  from public, anon, authenticated, service_role;

comment on function app_private.has_organization_financial_permission(uuid, text) is
  'Requires effective Organization-space access. President/delegated Vice-President and Treasurer: all financial rights; activated Treasurer Adjunct: view/manage but never collect/pay; Secretary and activated Secretary Adjunct: view only.';
comment on function app_private.has_organization_technical_permission(uuid, text) is
  'Internal technical authorization predicate. President/delegated Vice-President: all including access administration; IT Manager: view/operate/configure only, never independent access administration.';

commit;
