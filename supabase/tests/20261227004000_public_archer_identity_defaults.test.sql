begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

insert into auth.users (
 id,aud,role,email,encrypted_password,email_confirmed_at,
 raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
 ('66000000-0000-4000-8000-000000000041','authenticated','authenticated','archer-public-default@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000041',true);
select extensions.lives_ok(
 $$select public.save_my_archer_profile('Alexandre','Durand','Longjumeau','Essonne','France','1990-04-12')$$,
 'creating an Archer profile initializes its public identity card'
);
select extensions.is(
 public.get_my_archer_profile_visibility()->'first_name',
 '["public","other_archers"]'::jsonb,
 'first name is public by default'
);
select extensions.is(
 public.get_my_archer_profile_visibility()->'last_name',
 '["public","other_archers"]'::jsonb,
 'last name is public by default'
);
select extensions.is(
 public.get_my_archer_profile_visibility()->'city',
 '["public","other_archers"]'::jsonb,
 'city is public by default'
);
select extensions.throws_ok(
 $$select public.save_my_archer_profile_visibility('{"contact_email":["public"]}'::jsonb)$$,
 '22023', null, 'the contact email cannot be shared publicly'
);

reset role;
select * from extensions.finish();
rollback;
