begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(7);
insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('66000000-0000-4000-8000-000000000031','authenticated','authenticated','equipment-one@example.test','x',now(),'{}','{}',now(),now()),
('66000000-0000-4000-8000-000000000032','authenticated','authenticated','equipment-two@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000031',true);
select extensions.is(
 (public.save_my_archer_equipment_item('bow','Arc classique','{"brand":"W&W","model":"Atom X"}'::jsonb)) is not null,
 true, 'an active account can save its own bow'
);
select extensions.is(jsonb_array_length(public.get_my_archer_equipment()),1,'the owner can list its equipment');
select extensions.is(public.get_my_archer_equipment()->0->>'label','Arc classique','the owner receives its saved item details');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000032',true);
select extensions.is(jsonb_array_length(public.get_my_archer_equipment()),0,'a second account cannot see the first account equipment');
select extensions.throws_ok($$select count(*) from public.archer_equipment_items$$,'42501',null,'authenticated users cannot read the private table directly');
select extensions.throws_ok($$select public.save_my_archer_equipment_item('unknown','Invalid')$$,'22023',null,'unsupported equipment item types are rejected');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000031',true);
select extensions.lives_ok(
 $$select public.delete_my_archer_equipment_item((public.get_my_archer_equipment()->0->>'id')::uuid)$$,
 'the owner can delete its own equipment item'
);
reset role;
select * from extensions.finish();
rollback;
