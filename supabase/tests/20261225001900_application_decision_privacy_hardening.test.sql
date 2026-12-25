begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(2);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('51900000-0000-4000-8000-000000000001','authenticated','authenticated','probe-secretary@example.test','x',now(),'{}','{}',now(),now()),
 ('51900000-0000-4000-8000-000000000002','authenticated','authenticated','probe-applicant@example.test','x',now(),'{}','{}',now(),now()),
 ('51900000-0000-4000-8000-000000000003','authenticated','authenticated','probe-treasurer@example.test','x',now(),'{}','{}',now(),now());
create temporary table probe_org(id uuid);
create temporary table probe_app(id uuid);
grant select,insert on probe_org,probe_app to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','51900000-0000-4000-8000-000000000001',true);
insert into probe_org select public.create_organization('Application privacy probe');
reset role;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'51900000-0000-4000-8000-000000000003','active',current_date,'51900000-0000-4000-8000-000000000001' from probe_org;
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'51900000-0000-4000-8000-000000000003','treasurer',current_date,'51900000-0000-4000-8000-000000000001' from probe_org;
update public.organizations set verification_status='verified' where id=(select id from probe_org);
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'51900000-0000-4000-8000-000000000001','secretary',current_date,'51900000-0000-4000-8000-000000000001' from probe_org;
set local role authenticated;
select set_config('request.jwt.claim.sub','51900000-0000-4000-8000-000000000002',true);
insert into probe_app select public.submit_organization_membership_application((select id from probe_org));
select extensions.throws_ok(
 pg_catalog.format('select public.record_organization_application_decision_and_admission(%L,%L,%L,%L,%L,%L)',
 (select id from probe_app),'refused',current_date,'Conseil','PV-PROBE',null),
 '42501',null,'an unauthorized account cannot distinguish an existing application id');
select extensions.throws_ok(
 'select public.record_organization_application_decision_and_admission(''51900000-0000-4000-8000-000000000099'',''refused'',current_date,''Conseil'',null,null)',
 '42501',null,'an unauthorized account receives the same response for an unknown application id');
reset role;
select * from extensions.finish();
rollback;
