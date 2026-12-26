-- pgTAP contract for President-only membership termination.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(19);

select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_organization_membership_admin_list(uuid)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.end_organization_membership_by_president(uuid,uuid,text,date,text)','EXECUTE'),
 'authenticated users can call the scoped membership administration RPCs'
);
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.get_organization_membership_admin_list(uuid)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.end_organization_membership_by_president(uuid,uuid,text,date,text)','EXECUTE'),
 'anonymous users cannot administer memberships'
);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('52900000-0000-4000-8000-000000000001','authenticated','authenticated','president-029@example.test','x',now(),'{}','{}',now(),now()),
 ('52900000-0000-4000-8000-000000000002','authenticated','authenticated','treasurer-029@example.test','x',now(),'{}','{}',now(),now()),
 ('52900000-0000-4000-8000-000000000003','authenticated','authenticated','member-029@example.test','x',now(),'{}','{}',now(),now()),
 ('52900000-0000-4000-8000-000000000004','authenticated','authenticated','secretary-029@example.test','x',now(),'{}','{}',now(),now());

create temporary table member_admin_org(id uuid);
create temporary table member_admin_treasurer(uuid uuid);
create temporary table member_admin_person(uuid uuid);
create temporary table member_admin_secretary(uuid uuid);
create temporary table member_admin_president_membership(uuid uuid);
create temporary table member_admin_treasurer_membership(uuid uuid);
create temporary table member_admin_secretary_membership(uuid uuid);
grant select,insert on member_admin_org,member_admin_treasurer,member_admin_person,member_admin_secretary,member_admin_president_membership,member_admin_treasurer_membership,member_admin_secretary_membership to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
insert into member_admin_org select public.create_organization('President membership administration test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52900000-0000-4000-8000-000000000002','active',current_date,'52900000-0000-4000-8000-000000000001' from member_admin_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52900000-0000-4000-8000-000000000003','active',current_date,'52900000-0000-4000-8000-000000000001' from member_admin_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52900000-0000-4000-8000-000000000004','active',current_date,'52900000-0000-4000-8000-000000000001' from member_admin_org;

insert into member_admin_president_membership
select id from public.organization_memberships
where organization_id=(select id from member_admin_org)
  and account_id='52900000-0000-4000-8000-000000000001';
insert into member_admin_treasurer_membership
select id from public.organization_memberships
where organization_id=(select id from member_admin_org)
  and account_id='52900000-0000-4000-8000-000000000002';
insert into member_admin_secretary_membership
select id from public.organization_memberships
where organization_id=(select id from member_admin_org)
  and account_id='52900000-0000-4000-8000-000000000004';
insert into member_admin_person
select id from public.organization_memberships
where organization_id=(select id from member_admin_org)
  and account_id='52900000-0000-4000-8000-000000000003';


set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
insert into member_admin_treasurer
select public.assign_organization_application_responsibility(
 (select id from member_admin_org),'52900000-0000-4000-8000-000000000002','treasurer');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
insert into member_admin_secretary
select public.assign_organization_application_responsibility(
 (select id from member_admin_org),'52900000-0000-4000-8000-000000000004','secretary');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
select public.assign_organization_application_responsibility(
 (select id from member_admin_org),'52900000-0000-4000-8000-000000000002','vice_president');
reset role;

update public.organizations set verification_status='verified' where id=(select id from member_admin_org);

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
select extensions.is(
 (select count(*) from public.get_organization_membership_admin_list((select id from member_admin_org))),
 4::bigint,'the President can list active members for the organization');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000003',true);
select extensions.throws_ok(
 pg_catalog.format('select * from public.get_organization_membership_admin_list(%L)',(select id from member_admin_org)),
 '42501',null,'an ordinary member cannot view the administrative member list');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000004',true);
select extensions.is(
 (select count(*) from public.get_organization_membership_admin_list((select id from member_admin_org))),
 4::bigint,'the Secretary can consult the active member list');
select extensions.is(
 public.can_end_organization_membership((select id from member_admin_org)),
 false,'the Secretary cannot end member memberships');
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_membership_by_president(%L,%L,%L)',
  (select id from member_admin_org),(select uuid from member_admin_person),'Tentative du Secretaire'),
 '42501',null,'the Secretary cannot revoke an active member membership');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_membership_by_president(%L,%L,%L)',
  (select id from member_admin_org),
  (select uuid from member_admin_president_membership),
  'Retrait volontaire'),
 '42501',null,'the President cannot use administrative revocation to end their own membership');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
select pg_catalog.set_config('test.member_to_remove',(select uuid::text from member_admin_person),true);
select extensions.lives_ok(
 pg_catalog.format('select public.end_organization_membership_by_president(%L,%L,%L)',
  (select id from member_admin_org),
  pg_catalog.current_setting('test.member_to_remove'),
  'Fin de l’adhésion décidée par le Président'),
 'the President can end another active member membership');
reset role;

select extensions.is(
 (select status from public.organization_memberships where id=pg_catalog.current_setting('test.member_to_remove')::uuid),
 'ended','the target membership is ended');
select extensions.ok(
 exists(select 1 from public.organization_membership_events
  where membership_id=pg_catalog.current_setting('test.member_to_remove')::uuid
    and event_type='membership_ended' and source_kind='administrative_record'
    and metadata->>'ended_by_president'='true'),
 'membership termination is recorded as an auditable administrative event');
select extensions.ok(
 exists(select 1 from public.organization_membership_events
  where membership_id=pg_catalog.current_setting('test.member_to_remove')::uuid
    and actor_account_id='52900000-0000-4000-8000-000000000001'
    and metadata->>'reason'='Fin de l’adhésion décidée par le Président'),
 'the event preserves the President as actor and the stated administrative reason');

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
select pg_catalog.set_config('test.secretary_to_remove',(select uuid::text from member_admin_secretary_membership),true);
select extensions.lives_ok(
 pg_catalog.format('select public.end_organization_membership_by_president(%L,%L,%L)',
  (select id from member_admin_org),
  pg_catalog.current_setting('test.secretary_to_remove'),
  'Fin de responsabilité du Secrétaire'),
 'the President can end a member membership and its associated application responsibility');
reset role;

select extensions.is(
 (select status from public.organization_office_assignments
  where id=(select uuid from member_admin_secretary)),
 'ended','membership termination also closes the member application responsibility');


set constraints all immediate;
set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_membership_by_president(%L,%L,%L)',
  (select id from member_admin_org),
  (select uuid from member_admin_treasurer_membership),
  'Retrait du Tresorier'),
 '23514',null,'the President cannot remove the only other distinct manager from a verified organization');
reset role;

select extensions.ok(
 exists(select 1 from public.organization_memberships where organization_id=(select id from member_admin_org)
  and account_id='52900000-0000-4000-8000-000000000002' and status='active'),
 'a blocked membership termination leaves the manager membership active');

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 pg_catalog.format('select public.manage_organization_member_access(%L,%L,%L,%L)',
  (select id from member_admin_org),
  (select uuid from member_admin_president_membership),
  'suspend','Test de suspension de l’accès du Président'),
 'the President can suspend their own Organization-space access');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','52900000-0000-4000-8000-000000000001',true);
select extensions.throws_ok(
 pg_catalog.format('select * from public.get_organization_membership_admin_list(%L)',
  (select id from member_admin_org)),
 '42501',null,'a President whose space access is suspended cannot list administrative members');
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_membership_by_president(%L,%L,%L)',
  (select id from member_admin_org),
  (select uuid from member_admin_treasurer_membership),
  'Tentative après suspension'),
 '42501',null,'a President whose space access is suspended cannot end another membership');
reset role;

select * from extensions.finish();
rollback;
