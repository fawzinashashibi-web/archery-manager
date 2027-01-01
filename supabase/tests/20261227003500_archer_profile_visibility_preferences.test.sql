begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(9);

insert into auth.users (
 id,aud,role,email,encrypted_password,email_confirmed_at,
 raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
 ('66000000-0000-4000-8000-000000000031','authenticated','authenticated','archer-visibility-one@example.test','x',now(),'{}','{}',now(),now()),
 ('66000000-0000-4000-8000-000000000032','authenticated','authenticated','archer-visibility-two@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000031',true);
select extensions.is(
 public.get_my_archer_profile_visibility(),
 '{}'::jsonb,
 'an account without an Archer profile has no visibility preferences yet'
);
select extensions.lives_ok(
 $$select public.save_my_archer_profile_visibility('{"first_name":["public"],"city":["other_archers"],"birth_date":["public"],"profile_photo":["other_archers"],"license_numbers":["public"]}'::jsonb)$$,
 'an Archer can save allowed audience choices for their own fields'
);
select extensions.is(
 public.get_my_archer_profile_visibility()->'first_name',
 '["public"]'::jsonb,
 'the owner can read back the selected public audience'
);
select extensions.is(
 public.get_my_archer_profile_visibility()->'birth_date',
 '["public"]'::jsonb,
 'the owner can explicitly enable public birth-date display'
);
select extensions.throws_ok(
 $$select public.save_my_archer_profile_visibility('{"first_name":["central_operations"]}'::jsonb)$$,
 '22023', null, 'an audience outside the field policy is rejected'
);
select extensions.throws_ok(
 $test$select public.save_my_archer_profile_visibility('{"date_of_birth":["public"]}'::jsonb)$test$,
 '22023', null, 'fields without configurable visibility cannot be changed'
);
select extensions.throws_ok(
 $test$select public.save_my_archer_profile_visibility('{"contact_email":["public"]}'::jsonb)$test$,
 '22023', null, 'contact email cannot be made public'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000032',true);
select extensions.is(
 public.get_my_archer_profile_visibility(),
 '{}'::jsonb,
 'a second Archer cannot read another account visibility preferences'
);
select extensions.throws_ok(
 $$select count(*) from public.archer_profile_visibility$$,
 '42501', null, 'authenticated users cannot directly read the visibility table'
);

reset role;
select * from extensions.finish();
rollback;
