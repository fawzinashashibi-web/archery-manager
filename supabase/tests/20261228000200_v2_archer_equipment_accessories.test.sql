begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(3);

insert into auth.users (id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('66000000-0000-4000-8000-000000000041','authenticated','authenticated','equipment-accessory@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000041',true);

select extensions.ok(
  public.save_my_archer_equipment_item('accessory','Viseur','{"brand":"Shibuya","model":"Ultima"}'::jsonb) is not null,
  'an Archer can save a standalone accessory'
);
select extensions.is(
  public.get_my_archer_equipment()->0->>'item_type',
  'accessory',
  'the owner can retrieve the saved accessory category'
);
select extensions.is(
  public.get_my_archer_equipment()->0->>'label',
  'Viseur',
  'the owner can retrieve the saved accessory label'
);

reset role;
select * from extensions.finish();
rollback;
