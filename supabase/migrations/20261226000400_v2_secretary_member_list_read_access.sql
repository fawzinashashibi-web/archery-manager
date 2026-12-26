-- Archery Manager V2
-- Secretary read access to member administration, without revocation authority.
begin;

create or replace function public.get_organization_membership_admin_list(
  p_organization_id uuid
)
returns table (
  membership_id uuid,
  account_id uuid,
  member_email text,
  joined_on date,
  is_current_account boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not (
    app_private.organization_actor_has_presidential_authority(p_organization_id)
    or app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor)
  ) then
    raise exception 'Only the active President, delegated Vice-President or active Secretary may consult organization membership administration'
      using errcode = '42501';
  end if;

  return query
    select m.id, m.account_id, au.email::text, m.joined_on,
      m.account_id = v_actor
    from public.organization_memberships m
    join public.user_accounts u on u.id = m.account_id and u.status = 'active'
    join auth.users au on au.id = m.account_id
    where m.organization_id = p_organization_id
      and m.status = 'active'
      and m.joined_on <= current_date
    order by m.joined_on, au.email;
end;
$$;

create or replace function public.can_end_organization_membership(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and app_private.organization_actor_has_presidential_authority(p_organization_id);
$$;

revoke all on function public.get_organization_membership_admin_list(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.can_end_organization_membership(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_organization_membership_admin_list(uuid)
  to authenticated;
grant execute on function public.can_end_organization_membership(uuid)
  to authenticated;

comment on function public.get_organization_membership_admin_list(uuid) is
  'Active President, delegated Vice-President or active Secretary/activated Secretary Adjunct may consult active organization members. This grants no membership termination authority.';
comment on function public.can_end_organization_membership(uuid) is
  'Returns whether the caller is the active President or currently delegated Vice-President and may end another member membership.';

commit;
