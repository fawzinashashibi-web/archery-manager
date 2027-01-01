-- Preserve President-authorized IT access administration while enforcing effective member-space access.
begin;
create or replace function app_private.organization_it_manager_has_access_administration_authorization(
  p_organization_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and app_private.has_organization_member_space_access(p_organization_id,auth.uid())
    and exists (
    select 1
    from public.organization_it_access_administration_authorizations access_grant
    join public.organization_office_assignments it
      on it.id=access_grant.it_manager_assignment_id
     and it.organization_id=access_grant.organization_id
     and it.account_id=access_grant.it_manager_account_id
     and it.office_code='it_manager'
     and it.status='active'
     and it.assigned_on<=current_date
    join public.organization_memberships membership
      on membership.organization_id=it.organization_id
     and membership.account_id=it.account_id
     and membership.status='active'
     and membership.joined_on<=current_date
    join public.user_accounts account
      on account.id=it.account_id and account.status='active'
    where access_grant.organization_id=p_organization_id
      and access_grant.status='active'
      and access_grant.it_manager_account_id=auth.uid()
  );
$$;
revoke all on function app_private.organization_it_manager_has_access_administration_authorization(uuid)
  from public,anon,authenticated,service_role;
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
  if v_actor is null or p_organization_id is null
    or not app_private.has_organization_member_space_access(p_organization_id,v_actor)
    or p_permission_code not in ('view','operate','configure','manage_access') then
    return false;
  end if;

  if app_private.organization_actor_has_presidential_authority(p_organization_id) then
    return true;
  end if;

  if p_permission_code='manage_access' then
    return app_private.organization_it_manager_has_access_administration_authorization(p_organization_id);
  end if;

  return p_permission_code in ('view','operate','configure') and exists (
    select 1
    from public.organization_memberships m
    join public.user_accounts u on u.id=m.account_id and u.status='active'
    join public.organization_office_assignments it
      on it.organization_id=m.organization_id and it.account_id=m.account_id
     and it.office_code='it_manager' and it.status='active'
     and it.assigned_on<=current_date
    where m.organization_id=p_organization_id and m.account_id=v_actor
      and m.status='active' and m.joined_on<=current_date
  );
end;
$$;
revoke all on function app_private.has_organization_technical_permission(uuid,text)
  from public,anon,authenticated,service_role;

comment on function app_private.has_organization_technical_permission(uuid,text) is
  'Requires effective Organization-space access. President/delegated Vice-President: all technical rights; IT Manager: view/operate/configure, and manage_access only with explicit active President authorization.';
commit;
