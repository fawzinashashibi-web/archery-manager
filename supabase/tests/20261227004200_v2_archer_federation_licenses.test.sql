begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(13);

insert into auth.users (
 id,aud,role,email,encrypted_password,email_confirmed_at,
 raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
 ('66420000-0000-4000-8000-000000000001','authenticated','authenticated','license-owner@example.test','x',now(),'{}','{}',now(),now()),
 ('66420000-0000-4000-8000-000000000002','authenticated','authenticated','license-other@example.test','x',now(),'{}','{}',now(),now());

select extensions.ok(
 pg_catalog.to_regclass('public.archer_federation_licenses') is not null,
 'the private Archer federation license table exists'
);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_my_archer_federation_licenses()','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.save_my_archer_federation_license(uuid,text,text,text,text)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.delete_my_archer_federation_license(uuid)','EXECUTE'),
 'authenticated owners can use the federation license operations'
);
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.get_my_archer_federation_licenses()','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.save_my_archer_federation_license(uuid,text,text,text,text)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.delete_my_archer_federation_license(uuid)','EXECUTE'),
 'anonymous visitors cannot use private federation license operations'
);

create temporary table saved_license(id uuid);
grant select,insert,update on saved_license to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','66420000-0000-4000-8000-000000000001',true);
insert into saved_license
select public.save_my_archer_federation_license(null,'FFTL','FFTL-2026-001','2026-2027','active');
select extensions.is(
 pg_catalog.jsonb_array_length(pg_catalog.to_jsonb(array(select license_id from public.get_my_archer_federation_licenses()))),
 1,
 'the owner can list the federation license they created'
);
select extensions.is(
 (select federation_name from public.get_my_archer_federation_licenses() limit 1),
 'FFTL',
 'the owner receives the saved federation name'
);
select extensions.is(
 (select license_number from public.get_my_archer_federation_licenses() limit 1),
 'FFTL-2026-001',
 'the owner receives the saved license number'
);
select extensions.lives_ok(
 $$select public.save_my_archer_federation_license(
   (select id from saved_license),'FFTL','FFTL-2026-002','2027-2028','active'
 )$$,
 'the owner can update their own federation license'
);
select extensions.is(
 (select license_number from public.get_my_archer_federation_licenses() limit 1),
 'FFTL-2026-002',
 'the owner sees the updated license number'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66420000-0000-4000-8000-000000000002',true);
select extensions.is(
 (select count(*)::integer from public.get_my_archer_federation_licenses()),
 0,
 'another Archer cannot discover the first Archer federation licenses'
);
select extensions.throws_ok(
 $$select count(*) from public.archer_federation_licenses$$,
 '42501', null,
 'authenticated users cannot directly read the private federation license table'
);
select extensions.throws_ok(
 $$select public.delete_my_archer_federation_license((select id from saved_license))$$,
 'P0002', null,
 'another Archer cannot delete a license they do not own'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66420000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 $$select public.delete_my_archer_federation_license((select id from saved_license))$$,
 'the owner can delete their own federation license'
);
select extensions.is(
 (select count(*)::integer from public.get_my_archer_federation_licenses()),
 0,
 'the deleted federation license no longer appears in the owner list'
);
reset role;

select * from extensions.finish();
rollback;
