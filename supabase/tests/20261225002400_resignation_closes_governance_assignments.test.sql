-- pgTAP contract for self-service resignation and governance closure.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);
select extensions.ok(pg_catalog.has_function_privilege('authenticated','public.resign_from_organization(uuid,date)','EXECUTE'),'authenticated members can invoke self-service resignation');
select extensions.ok(not pg_catalog.has_function_privilege('anon','public.resign_from_organization(uuid,date)','EXECUTE'),'anonymous users cannot resign');
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('52400000-0000-4000-8000-000000000001','authenticated','authenticated','resign-president@example.test','x',now(),'{}','{}',now(),now()),
 ('52400000-0000-4000-8000-000000000002','authenticated','authenticated','resign-secretary@example.test','x',now(),'{}','{}',now(),now()),
 ('52400000-0000-4000-8000-000000000003','authenticated','authenticated','resign-outsider@example.test','x',now(),'{}','{}',now(),now());
create temporary table resignation_org(id uuid);
create temporary table resignation_membership(id uuid);
create temporary table resignation_office(id uuid);
grant select,insert on resignation_org,resignation_membership,resignation_office to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','52400000-0000-4000-8000-000000000001',true);
insert into resignation_org select public.create_organization('Self resignation test');
reset role;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52400000-0000-4000-8000-000000000002','active',current_date,'52400000-0000-4000-8000-000000000001' from resignation_org;
insert into resignation_membership select id from public.organization_memberships where organization_id=(select id from resignation_org) and account_id='52400000-0000-4000-8000-000000000002';
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'52400000-0000-4000-8000-000000000002','secretary',current_date,'52400000-0000-4000-8000-000000000001' from resignation_org;
insert into resignation_office select id from public.organization_office_assignments where organization_id=(select id from resignation_org) and account_id='52400000-0000-4000-8000-000000000002' and office_code='secretary';
set local role authenticated;
select set_config('request.jwt.claim.sub','52400000-0000-4000-8000-000000000002',true);
select extensions.lives_ok(pg_catalog.format('select public.resign_from_organization(%L,current_date)',(select id from resignation_org)),'a member can personally resign without another officer approval');
reset role;
select extensions.is((select status from public.organization_memberships where id=(select id from resignation_membership)),'ended','the member active membership is closed');
select extensions.is((select status from public.organization_office_assignments where id=(select id from resignation_office)),'ended','the member own governance appointment is closed');
select extensions.ok(exists(select 1 from public.organization_membership_events where membership_id=(select id from resignation_membership) and event_type='resignation_recorded' and actor_account_id='52400000-0000-4000-8000-000000000002' and source_kind='member_declaration'),'the personal declaration is preserved in membership history');
set local role authenticated;
select set_config('request.jwt.claim.sub','52400000-0000-4000-8000-000000000003',true);
select extensions.throws_ok(pg_catalog.format('select public.resign_from_organization(%L,current_date)',(select id from resignation_org)),'P0002',null,'a non-member cannot submit a resignation');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','52400000-0000-4000-8000-000000000001',true);
select extensions.throws_ok(pg_catalog.format('select public.resign_from_organization(%L,current_date+1)',(select id from resignation_org)),'22023',null,'a future resignation date is rejected');
reset role;
select * from extensions.finish();
rollback;
