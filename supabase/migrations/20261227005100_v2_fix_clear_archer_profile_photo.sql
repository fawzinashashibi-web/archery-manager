-- Preserve the previous object path when clearing a profile photo so the owner can remove it from Storage.
begin;

create or replace function public.clear_my_archer_profile_photo()
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_old_path text;
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active'
  ) then raise exception 'An active personal account is required' using errcode = '42501'; end if;

  select p.profile_photo_path into v_old_path
  from public.archer_profiles p
  where p.account_id = v_actor
  for update;

  if not found then raise exception 'Archer profile not found' using errcode = 'P0002'; end if;

  update public.archer_profiles
  set profile_photo_path = null, updated_at = pg_catalog.now()
  where account_id = v_actor;

  return v_old_path;
end;
$$;

revoke all on function public.clear_my_archer_profile_photo() from public, anon, authenticated, service_role;
grant execute on function public.clear_my_archer_profile_photo() to authenticated;
commit;
