-- pgTAP contract for President-only application responsibility management.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(11);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.get_organization_responsibility_management(uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.assign_organization_application_responsibility(uuid,uuid,text)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.end_organization_application_responsibility(uuid,uuid,text)','EXECUTE'),
  'authenticated users can reach only the scoped public management RPCs'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.get_organization_responsibility_management(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.assign_organization_application_responsibility(uuid,uuid,text)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.end_organization_application_responsibility(uuid,uuid,text)','EXECUTE'),
  'anonymous users cannot access responsibility management'
);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('52800000-0000-4000-8000-000000000001','authenticated','authenticated','president-028@example.test','x',now(),'{}','{}',now(),now()),
 ('52800000-0000-4000-8000-000000000002','authenticated','authenticated','member-028@example.test','x',now(),'{}','{}',now(),now()),
 ('52800000-0000-4000-8000-000000000003','authenticated','authenticated','member-028b@example.test','x',now(),'{}','{}',now(),now());

create temporary table responsibility_org(id uuid);
create temporary table responsibility_treasurer(id uuid);
create temporary table responsibility_secretary(id uuid);
grant select,insert on responsibility_org,responsibility_treasurer,responsibility_secretary to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','52800000-0000-4000-8000-000000000001',true);
insert into responsibility_org select public.create_organization('Responsibility management test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52800000-0000-4000-8000-000000000002','active',current_date,'52800000-0000-4000-8000-000000000001' from responsibility_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52800000-0000-4000-8000-000000000003','active',current_date,'52800000-0000-4000-8000-000000000001' from responsibility_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','52800000-0000-4000-8000-000000000001',true);
insert into responsibility_secretary
select public.assign_organization_application_responsibility(
 (select id from responsibility_org),'52800000-0000-4000-8000-000000000001','secretary');
reset role;

select extensions.ok(
 not app_private.organization_has_two_active_managers((select id from responsibility_org)),
 'President and Secretary responsibilities held by one person count as one manager'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','52800000-0000-4000-8000-000000000001',true);
insert into responsibility_treasurer
select public.assign_organization_application_responsibility(
 (select id from responsibility_org),'52800000-0000-4000-8000-000000000002','treasurer');
reset role;

select extensions.ok(
 (select count(*)=1 from public.organization_office_assignments a
  where a.id=(select id from responsibility_treasurer)
    and a.office_code='treasurer' and a.account_id='52800000-0000-4000-8000-000000000002'),
 'President can nominate an active member as Treasurer'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','52800000-0000-4000-8000-000000000001',true);
select public.assign_organization_application_responsibility(
 (select id from responsibility_org),'52800000-0000-4000-8000-000000000002','vice_president');
reset role;

update public.organizations set verification_status='verified' where id=(select id from responsibility_org);
select extensions.ok(
 (select verification_status='verified' from public.organizations where id=(select id from responsibility_org)),
 'the organization can be verified after two distinct active managers are appointed'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','52800000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 pg_catalog.format('select public.assign_organization_application_responsibility(%L,%L,%L)',
  (select id from responsibility_org),'52800000-0000-4000-8000-000000000003','secretary'),
 '42501',null,'a non-President cannot nominate an application responsibility');
reset role;

set constraints all immediate;

set local role authenticated;
select set_config('request.jwt.claim.sub','52800000-0000-4000-8000-000000000001',true);
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_application_responsibility(%L,%L,%L)',
  (select id from responsibility_org),(select id from responsibility_treasurer),'Retrait de test'),
 '23514',null,'revocation is rejected when it would leave fewer than two distinct active managers');
reset role;

select extensions.ok(
 exists(select 1 from public.organization_office_assignments where id=(select id from responsibility_treasurer) and status='active'),
 'a rejected revocation leaves the existing responsibility unchanged'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','52800000-0000-4000-8000-000000000001',true);
select pg_catalog.pg_sleep(0.01);
select extensions.lives_ok(
 pg_catalog.format('select public.end_organization_application_responsibility(%L,%L,%L)',
  (select id from responsibility_org),(select id from responsibility_secretary),'Fin de mission'),
 'President can revoke the Secretary responsibility held by the President while the Treasurer remains active');
reset role;

select extensions.ok(
 exists(select 1 from public.organization_office_assignments where id=(select id from responsibility_secretary) and status='ended'),
 'revocation is preserved as a historical ended assignment'
);
select extensions.is(
 (select count(*) from public.organization_office_assignments where id=(select id from responsibility_secretary) and status='active'),
 0::bigint,'the ended Secretary responsibility is no longer active'
);

select * from extensions.finish();
rollback;
