-- Allow a photo to be attached before the Archer has completed the rest of the profile.
begin;

create or replace function public.save_my_archer_profile_photo(p_photo_path text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active'
  ) then raise exception 'An active personal account is required' using errcode = '42501'; end if;

  if p_photo_path is null or pg_catalog.char_length(p_photo_path) > 1024
    or (storage.foldername(p_photo_path))[1] <> v_actor::text
    or not exists (
      select 1 from storage.objects o
      where o.bucket_id = 'archer-profile-photos' and o.name = p_photo_path
    )
  then raise exception 'Invalid profile photo object' using errcode = '22023'; end if;

  insert into public.archer_profiles(account_id, profile_photo_path)
  values (v_actor, p_photo_path)
  on conflict (account_id) do update
    set profile_photo_path = excluded.profile_photo_path,
        updated_at = pg_catalog.now();
end;
$$;

revoke all on function public.save_my_archer_profile_photo(text) from public, anon, authenticated, service_role;
grant execute on function public.save_my_archer_profile_photo(text) to authenticated;
commit;
