-- Archery Manager V2
-- Organization membership administration must respect explicit Archer consent.
begin;

create or replace function public.get_organization_membership_admin_list(p_organization_id uuid)
returns table(membership_id uuid,account_id uuid,member_email text,joined_on date,is_current_account boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not app_private.has_organization_member_space_access(p_organization_id,v_actor)
    or not (
      app_private.organization_actor_has_presidential_authority(p_organization_id)
      or app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor)
    ) then
    raise exception 'Only an authorized Organization officer may consult membership administration' using errcode='42501';
  end if;
  return query
    select m.id,m.account_id,
      case when exists (
        select 1 from public.archer_profile_visibility v
        where v.account_id=m.account_id and v.field_key='contact_email'
          and 'affiliated_organization'=any(v.enabled_audiences)
      ) then au.email::text else null::text end,
      m.joined_on,m.account_id=v_actor
    from public.organization_memberships m
    join public.user_accounts u on u.id=m.account_id and u.status='active'
    join auth.users au on au.id=m.account_id
    where m.organization_id=p_organization_id and m.status='active' and m.joined_on<=current_date
    order by m.joined_on,au.email;
end;
$$;

create or replace function public.get_organization_member_private_profile(
  p_organization_id uuid,p_member_account_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid(); v_email text;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if not (
    app_private.organization_actor_has_presidential_authority(p_organization_id)
    or app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor)
    or app_private.has_organization_financial_permission(p_organization_id,'view')
  ) then
    raise exception 'The caller cannot consult member administration data' using errcode='42501';
  end if;
  if not exists(
    select 1 from public.organization_memberships m
    join public.user_accounts u on u.id=m.account_id and u.status='active'
    where m.organization_id=p_organization_id and m.account_id=p_member_account_id
      and m.status='active' and m.joined_on<=current_date
  ) then raise exception 'Active organization membership not found' using errcode='P0002'; end if;
  select case when exists(
    select 1 from public.archer_profile_visibility v
    where v.account_id=p_member_account_id and v.field_key='contact_email'
      and 'affiliated_organization'=any(v.enabled_audiences)
  ) then au.email::text else null::text end into v_email
  from auth.users au where au.id=p_member_account_id;
  if not found then raise exception 'Member profile not found' using errcode='P0002'; end if;
  return pg_catalog.jsonb_build_object('account_id',p_member_account_id,'email',v_email);
end;
$$;

revoke all on function public.get_organization_membership_admin_list(uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_organization_member_private_profile(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_membership_admin_list(uuid) to authenticated;
grant execute on function public.get_organization_member_private_profile(uuid,uuid) to authenticated;

comment on function public.get_organization_membership_admin_list(uuid) is
  'Lists active memberships; member email is returned only when the Archer explicitly enabled affiliated_organization visibility for contact_email.';
comment on function public.get_organization_member_private_profile(uuid,uuid) is
  'Returns only the member email, and only with explicit affiliated_organization contact_email visibility. Birth date, photo and federation license details are not disclosed to Organization officers.';

commit;
