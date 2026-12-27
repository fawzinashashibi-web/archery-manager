-- Preserve President-authorized IT access administration while enforcing effective member-space access.
begin;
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
commit;
