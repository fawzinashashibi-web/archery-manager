begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

insert into auth.users (
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
 ('66000000-0000-4000-8000-000000000021','authenticated','authenticated','archer-profile-one@example.test','x',now(),'{}','{}',now(),now()),
 ('66000000-0000-4000-8000-000000000022','authenticated','authenticated','archer-profile-two@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000021',true);
select extensions.lives_ok(
 $$select public.save_my_archer_profile('Camille','Martin','Lyon','Rhône','France')$$,
 'an active account can save its own profile'
);
select extensions.is(
 public.get_my_archer_profile()->>'first_name',
 'Camille',
 'an account can read its own profile'
);
select extensions.is(
 public.get_my_archer_profile()->>'city',
 'Lyon',
 'the saved private location is returned to its owner'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000022',true);
select extensions.is(
 public.get_my_archer_profile()->>'first_name',
 '',
 'a second account receives an empty profile, not another account data'
);
select extensions.throws_ok(
 $$select count(*) from public.archer_profiles$$,
 '42501', null,
 'authenticated users cannot directly read the private profile table'
);
reset role;

select * from extensions.finish();
rollback;
