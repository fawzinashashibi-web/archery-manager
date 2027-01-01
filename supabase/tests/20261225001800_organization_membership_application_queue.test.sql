begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(9);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_organization_membership_application_queue(uuid)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)','EXECUTE'),
 'authenticated role can call the scoped Secretary queue and recording RPCs');
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.get_organization_membership_application_queue(uuid)','EXECUTE')
 and not pg_catalog.has_table_privilege('authenticated','public.organization_membership_applications','SELECT'),
 'anonymous access and direct application table reads remain denied');

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('51800000-0000-4000-8000-000000000001','authenticated','authenticated','secretary@example.test','x',now(),'{}','{}',now(),now()),
 ('51800000-0000-4000-8000-000000000002','authenticated','authenticated','applicant@example.test','x',now(),'{}','{}',now(),now()),
 ('51800000-0000-4000-8000-000000000003','authenticated','authenticated','treasurer@example.test','x',now(),'{}','{}',now(),now()),
 ('51800000-0000-4000-8000-000000000004','authenticated','authenticated','president@example.test','x',now(),'{}','{}',now(),now());
create temporary table queue_org(id uuid);
create temporary table queue_app(id uuid);
create temporary table queue_decision(id uuid);
grant select,insert on queue_org,queue_app,queue_decision to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','51800000-0000-4000-8000-000000000001',true);
insert into queue_org select public.create_organization('Secretary queue test');
reset role;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'51800000-0000-4000-8000-000000000003','active',current_date,'51800000-0000-4000-8000-000000000001' from queue_org;
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'51800000-0000-4000-8000-000000000003','treasurer',current_date,'51800000-0000-4000-8000-000000000001' from queue_org;
update public.organizations set verification_status='verified' where id=(select id from queue_org);
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'51800000-0000-4000-8000-000000000001','secretary',current_date,'51800000-0000-4000-8000-000000000001' from queue_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'51800000-0000-4000-8000-000000000004','active',current_date,'51800000-0000-4000-8000-000000000001' from queue_org;
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'51800000-0000-4000-8000-000000000004','president',current_date,'51800000-0000-4000-8000-000000000001' from queue_org;
set local role authenticated;
select set_config('request.jwt.claim.sub','51800000-0000-4000-8000-000000000002',true);
insert into queue_app select public.submit_organization_membership_application((select id from queue_org));
select extensions.throws_ok(
 pg_catalog.format('select * from public.get_organization_membership_application_queue(%L)',(select id from queue_org)),
 '42501',null,'an applicant cannot inspect an organization application queue');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','51800000-0000-4000-8000-000000000001',true);
select extensions.is(
 (select applicant_email from public.get_organization_membership_application_queue((select id from queue_org)) limit 1),
 null::text,'the Secretary cannot see applicant email without explicit contact-sharing consent');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','51800000-0000-4000-8000-000000000004',true);
select extensions.ok(public.can_manage_organization_membership_applications((select id from queue_org)),
 'the President has the same application-administration capability');
select extensions.is((select count(*) from public.get_organization_membership_application_queue((select id from queue_org))),1::bigint,
 'the President can consult pending applications');
reset role;
insert into public.archer_profile_visibility(account_id,field_key,enabled_audiences)
values ('51800000-0000-4000-8000-000000000002','contact_email',array['affiliated_organization']::text[]);
set local role authenticated;
select set_config('request.jwt.claim.sub','51800000-0000-4000-8000-000000000001',true);
select extensions.is(
 (select applicant_email from public.get_organization_membership_application_queue((select id from queue_org)) limit 1),
 'applicant@example.test'::text,'the Secretary can see applicant email after explicit Organization contact-sharing consent');
select set_config('request.jwt.claim.sub','51800000-0000-4000-8000-000000000004',true);
insert into queue_decision select public.record_organization_application_decision_and_admission(
 (select id from queue_app),'approved',current_date,'Conseil d’administration','PV-ADM-2026-01',current_date);
reset role;
select extensions.is(
 (select status from public.organization_membership_applications where id=(select id from queue_app)),
 'admitted'::text,'approved application and membership are completed atomically');
select extensions.is(
 (select count(*) from public.organization_membership_events e
  where e.account_id='51800000-0000-4000-8000-000000000002' and e.event_type='membership_recorded'),
 1::bigint,'successful Secretary recording creates the decision-backed membership event');
select * from extensions.finish();
rollback;
