begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(10);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.submit_organization_membership_application(uuid)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.withdraw_organization_membership_application(uuid)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.get_my_organization_membership_applications()','EXECUTE'),
 'authenticated users can call the scoped application and atomic admission workflows');
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.submit_organization_membership_application(uuid)','EXECUTE')
 and not pg_catalog.has_function_privilege('authenticated','public.organization_membership_applications','SELECT')
 and not pg_catalog.has_table_privilege('authenticated','public.organization_membership_applications','INSERT')
 and not pg_catalog.has_function_privilege('authenticated','public.record_organization_application_decision(uuid,text,date,text,text)','EXECUTE'),
 'anonymous, direct table access, and standalone decision recording are denied');
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('51500000-0000-4000-8000-000000000001','authenticated','authenticated','app-secretary@example.test','x',now(),'{}','{}',now(),now()),
 ('51500000-0000-4000-8000-000000000002','authenticated','authenticated','applicant@example.test','x',now(),'{}','{}',now(),now()),
 ('51500000-0000-4000-8000-000000000003','authenticated','authenticated','treasurer@example.test','x',now(),'{}','{}',now(),now());
create temporary table app_org(id uuid);
create temporary table first_app(id uuid);
create temporary table second_app(id uuid);
create temporary table third_app(id uuid);
create temporary table refused_decision(id uuid);
create temporary table approved_decision(id uuid);
create temporary table admitted_member(id uuid);
grant select,insert on app_org,first_app,second_app,third_app,refused_decision,approved_decision,admitted_member to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','51500000-0000-4000-8000-000000000001',true);
insert into app_org select public.create_organization('Application workflow test');
reset role;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'51500000-0000-4000-8000-000000000003','active',current_date,'51500000-0000-4000-8000-000000000001' from app_org;
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'51500000-0000-4000-8000-000000000003','treasurer',current_date,'51500000-0000-4000-8000-000000000001' from app_org;
update public.organizations set verification_status='verified' where id=(select id from app_org);
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'51500000-0000-4000-8000-000000000001','secretary',current_date,'51500000-0000-4000-8000-000000000001' from app_org;
set local role authenticated;
select set_config('request.jwt.claim.sub','51500000-0000-4000-8000-000000000002',true);
insert into first_app select public.submit_organization_membership_application((select id from app_org));
select extensions.is((select status from public.get_my_organization_membership_applications() where application_id=(select id from first_app)),
 'submitted','candidate can submit an application to a verified organization');
select extensions.throws_ok(
 pg_catalog.format('select public.submit_organization_membership_application(%L)',(select id from app_org)),
 '23505',null,'duplicate pending application is refused');
select public.withdraw_organization_membership_application((select id from first_app));
insert into second_app select public.submit_organization_membership_application((select id from app_org));
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','51500000-0000-4000-8000-000000000001',true);
insert into refused_decision select public.record_organization_application_decision_and_admission(
 (select id from second_app),'refused',current_date,'Conseil d’administration','PV-REFUS-01',null);
reset role;
select extensions.is((select status from public.organization_membership_applications where id=(select id from second_app)),
 'refused','Secretary records prior collegial refusal without deciding it');
select extensions.is((select application_id from public.organization_membership_decisions where id=(select id from refused_decision)),
 (select id from second_app),'refusal is permanently linked to its individual application');
set local role authenticated;
select set_config('request.jwt.claim.sub','51500000-0000-4000-8000-000000000002',true);
insert into third_app select public.submit_organization_membership_application((select id from app_org));
select extensions.is((select count(*) from public.get_my_organization_membership_applications()),3::bigint,
 'applicant can read only their own complete application history');
reset role;
select extensions.is((select count(*) from public.organization_membership_applications where organization_id=(select id from app_org) and account_id='51500000-0000-4000-8000-000000000002'),
 3::bigint,'a refused application does not prevent a later distinct application');
set local role authenticated;
select set_config('request.jwt.claim.sub','51500000-0000-4000-8000-000000000001',true);
insert into approved_decision select public.record_organization_application_decision_and_admission(
 (select id from third_app),'approved',current_date,'Conseil d’administration','PV-APPROVAL-02',current_date);
reset role;
insert into admitted_member
select id from public.organization_memberships
where organization_id=(select id from app_org) and account_id='51500000-0000-4000-8000-000000000002' and status='active';
select extensions.is((select status from public.organization_membership_applications where id=(select id from third_app)),
 'approved','atomic approval closes the application as approved');
select extensions.is((select count(*) from public.organization_membership_events where membership_id=(select id from admitted_member) and event_type='membership_recorded'),
 1::bigint,'atomic admission creates the membership and its decision-backed event');
select * from extensions.finish();
rollback;
