begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(19);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('55000000-0000-4000-8000-000000000001','authenticated','authenticated','president-access@example.test','x',now(),'{}','{}',now(),now()),
 ('55000000-0000-4000-8000-000000000002','authenticated','authenticated','it-access@example.test','x',now(),'{}','{}',now(),now()),
 ('55000000-0000-4000-8000-000000000003','authenticated','authenticated','member-access@example.test','x',now(),'{}','{}',now(),now());

create temporary table access_test_org(id uuid);
create temporary table access_test_membership(id uuid);
create temporary table access_test_authorization(id uuid);
create temporary table access_test_grant(id uuid);
grant select,insert on access_test_org,access_test_membership,access_test_authorization,access_test_grant to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000001',true);
insert into access_test_org values(public.create_organization('Access lifecycle test'));
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'55000000-0000-4000-8000-000000000002','active',current_date,'55000000-0000-4000-8000-000000000001' from access_test_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'55000000-0000-4000-8000-000000000003','active',current_date,'55000000-0000-4000-8000-000000000001' from access_test_org;
insert into access_test_membership select id from public.organization_memberships
where organization_id=(select id from access_test_org) and account_id='55000000-0000-4000-8000-000000000003';

set local role authenticated;
select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000001',true);
select public.assign_organization_application_responsibility(
 (select id from access_test_org),'55000000-0000-4000-8000-000000000002','it_manager');
reset role;

select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000002',true);
select extensions.ok(not app_private.has_organization_technical_permission((select id from access_test_org),'manage_access'),
 'IT Manager has no access-administration authority before President authorization');
select extensions.throws_ok(
 pg_catalog.format('select public.get_organization_member_access_admin_list(%L)',(select id from access_test_org)),
 '42501',null,'IT Manager cannot list member access before authorization');

set local role authenticated;
select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000001',true);
insert into access_test_authorization
select public.set_organization_it_access_administration_authorization(
 (select id from access_test_org),true,'Accord explicite du Président pour les accès de cette Organisation');
reset role;

select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000002',true);
select extensions.ok(app_private.has_organization_technical_permission((select id from access_test_org),'manage_access'),
 'Explicitly authorized IT Manager may administer access');
select extensions.is((select count(*) from public.get_organization_member_access_admin_list((select id from access_test_org))),3::bigint,
 'Authorized IT Manager can list only this Organization active members');
insert into access_test_grant
select id from public.organization_member_access_grants
where membership_id=(select id from access_test_membership) and status='active';

select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000003',true);
select extensions.ok(app_private.has_organization_member_space_access((select id from access_test_org),'55000000-0000-4000-8000-000000000003'),
 'Active membership automatically provisions effective Organization space access');
select extensions.throws_ok(
 pg_catalog.format('select public.manage_organization_member_access(%L,%L,%L,%L)',
 (select id from access_test_org),(select id from access_test_membership),'suspend','Tentative membre'),
 '42501',null,'Ordinary member cannot suspend their own access');

set local role authenticated;
select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000002',true);
select public.manage_organization_member_access((select id from access_test_org),(select id from access_test_membership),
 'suspend','Suspension temporaire demandée par le Président');
reset role;
select extensions.ok(not app_private.has_organization_member_space_access((select id from access_test_org),'55000000-0000-4000-8000-000000000003'),
 'Suspended access is no longer effective');
select extensions.throws_ok(
 pg_catalog.format('select public.manage_organization_member_access(%L,%L,%L,%L)',
 (select id from access_test_org),(select id from access_test_membership),'grant','Nouvel accès'),
 '23505',null,'A suspended access cannot be duplicated by a new grant');

select public.manage_organization_member_access((select id from access_test_org),(select id from access_test_membership),
 'reactivate','Rétablissement autorisé après vérification');
select extensions.ok(app_private.has_organization_member_space_access((select id from access_test_org),'55000000-0000-4000-8000-000000000003'),
 'Reactivated access becomes effective again');

select public.manage_organization_member_access((select id from access_test_org),(select id from access_test_membership),
 'revoke','Retrait définitif de cet accès organisationnel');
select extensions.ok(not app_private.has_organization_member_space_access((select id from access_test_org),'55000000-0000-4000-8000-000000000003'),
 'Revoked access is no longer effective');
select extensions.is((select count(*) from public.organization_member_access_events
 where membership_id=(select id from access_test_membership)),4::bigint,
 'Grant, suspension, reactivation and revocation are all preserved in append-only history');
select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000002',true);
set local role authenticated;
select extensions.is(
 (select count(*) from public.get_organization_member_access_events((select id from access_test_org))),
 6::bigint,
 'Authorized IT Manager can consult the complete access decision history');
select extensions.ok(
 (select event_type='access_revoked' and actor_email='it-access@example.test'
   and member_email='member-access@example.test' and reason='Retrait définitif de cet accès organisationnel'
  from public.get_organization_member_access_events((select id from access_test_org),1)),
 'History shows the latest decision, affected member, actor and reason');
select set_config('request.jwt.claim.sub','55000000-0000-4000-8000-000000000003',true);
select extensions.throws_ok(
 pg_catalog.format('select count(*) from public.get_organization_member_access_events(%L)',(select id from access_test_org)),
 '42501',null,'Ordinary members cannot consult access administration history');
reset role;
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.get_organization_member_access_events(uuid,integer)','EXECUTE'),
 'Anonymous users cannot consult organization access history');

select extensions.ok((select status='revoked' from public.organization_member_access_grants where id=(select id from access_test_grant)),
 'Revoked grant remains as immutable historical record');
select extensions.ok(not pg_catalog.has_table_privilege('authenticated','public.organization_member_access_events','select'),
 'Access event history cannot be read directly by authenticated clients');
select extensions.ok((select status='active' from public.organization_memberships where id=(select id from access_test_membership)),
 'Access suspension and revocation never terminate the underlying membership');
select extensions.ok((select status='active' from public.user_accounts where id='55000000-0000-4000-8000-000000000003'),
 'Access suspension and revocation never disable the personal account');

select * from extensions.finish();
rollback;
