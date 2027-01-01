-- pgTAP contract for private Archer profile photo storage.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);

select extensions.ok(
  exists (select 1 from storage.buckets where id = 'archer-profile-photos' and public = false and file_size_limit = 5242880),
  'Archer profile photo bucket is private and size-limited'
);

select extensions.ok(
  exists (select 1 from storage.buckets where id = 'archer-profile-photos' and allowed_mime_types = array['image/jpeg','image/png','image/webp']),
  'only supported image formats are accepted'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Archer profile photos private read' and cmd = 'SELECT'),
  'profile photo reads use an explicit private policy'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Archer profile photos owner insert' and cmd = 'INSERT'),
  'only the owner can upload a profile photo'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'Archer profile photos owner delete' and cmd = 'DELETE'),
  'only the owner can delete a profile photo object'
);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.save_my_archer_profile_photo(text)', 'EXECUTE')
  and pg_catalog.has_function_privilege('authenticated', 'public.clear_my_archer_profile_photo()', 'EXECUTE'),
  'authenticated owners can manage their profile photo through guarded RPCs'
);

select extensions.ok(
  not pg_catalog.has_function_privilege('anon', 'public.save_my_archer_profile_photo(text)', 'EXECUTE')
  and not pg_catalog.has_function_privilege('anon', 'public.clear_my_archer_profile_photo()', 'EXECUTE'),
  'anonymous users cannot manage profile photos'
);

select extensions.ok(
  not pg_catalog.has_function_privilege('anon', 'app_private.can_view_archer_private_profile_photo(uuid)', 'EXECUTE'),
  'anonymous users cannot invoke the private-photo authorization helper'
);

select * from extensions.finish();
rollback;
