-- Private Archer profile photos: owner-managed, visible only to authorized affiliated-organization officers.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('archer-profile-photos', 'archer-profile-photos', false, 5242880, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

create function app_private.can_view_archer_private_profile_photo(p_member_account_id uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_membership record;
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active'
  ) then return false; end if;

  for v_membership in
    select m.organization_id
    from public.organization_memberships m
    join public.user_accounts u on u.id = m.account_id and u.status = 'active'
    where m.account_id = p_member_account_id
      and m.status = 'active'
      and m.joined_on <= current_date
  loop
    if app_private.organization_actor_has_presidential_authority(v_membership.organization_id)
      or app_private.has_secretary_membership_admin_authority(v_membership.organization_id, v_actor)
      or app_private.has_organization_financial_permission(v_membership.organization_id, 'view')
    then return true; end if;
  end loop;
  return false;
end;
$$;

revoke all on function app_private.can_view_archer_private_profile_photo(uuid) from public, anon;
grant execute on function app_private.can_view_archer_private_profile_photo(uuid) to authenticated;

create policy "Archer profile photos private read"
on storage.objects for select to authenticated
using (
  bucket_id = 'archer-profile-photos'
  and (
    (storage.foldername(name))[1] = auth.uid()::text
    or app_private.can_view_archer_private_profile_photo(((storage.foldername(name))[1])::uuid)
  )
);

create policy "Archer profile photos owner insert"
on storage.objects for insert to authenticated
with check (
  bucket_id = 'archer-profile-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (select 1 from public.user_accounts u where u.id = auth.uid() and u.status = 'active')
);

create policy "Archer profile photos owner update"
on storage.objects for update to authenticated
using (
  bucket_id = 'archer-profile-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
)
with check (
  bucket_id = 'archer-profile-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create policy "Archer profile photos owner delete"
on storage.objects for delete to authenticated
using (
  bucket_id = 'archer-profile-photos'
  and (storage.foldername(name))[1] = auth.uid()::text
);

create function public.save_my_archer_profile_photo(p_photo_path text)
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

  update public.archer_profiles
  set profile_photo_path = p_photo_path, updated_at = pg_catalog.now()
  where account_id = v_actor;

  if not found then raise exception 'Archer profile not found' using errcode = 'P0002'; end if;
end;
$$;

create function public.clear_my_archer_profile_photo()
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

  update public.archer_profiles
  set profile_photo_path = null, updated_at = pg_catalog.now()
  where account_id = v_actor
  returning profile_photo_path into v_old_path;

  if not found then raise exception 'Archer profile not found' using errcode = 'P0002'; end if;
  return v_old_path;
end;
$$;

revoke all on function public.save_my_archer_profile_photo(text) from public, anon, authenticated, service_role;
revoke all on function public.clear_my_archer_profile_photo() from public, anon, authenticated, service_role;
grant execute on function public.save_my_archer_profile_photo(text) to authenticated;
grant execute on function public.clear_my_archer_profile_photo() to authenticated;

comment on bucket storage.buckets is 'Private Archer profile photos; owner uploads and authorized affiliated-organization officers may read.';
commit;
