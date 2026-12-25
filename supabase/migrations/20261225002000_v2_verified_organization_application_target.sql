-- A non-enumerable, authenticated lookup for a verified organization by its shared ID.
-- Only the public display name is returned; no contact or governance data is exposed.
begin;
create function public.get_verified_organization_membership_application_target(p_organization_id uuid)
returns table(organization_id uuid, organization_name text)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  return query
    select o.id,o.display_name
    from public.organizations o
    where o.id=p_organization_id and o.verification_status='verified';
end;
$$;
revoke all on function public.get_verified_organization_membership_application_target(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.get_verified_organization_membership_application_target(uuid) to authenticated;
comment on function public.get_verified_organization_membership_application_target(uuid) is
  'Resolves one shared organization UUID to its public display name only when verified; no directory or private organization data is exposed.';
commit;
