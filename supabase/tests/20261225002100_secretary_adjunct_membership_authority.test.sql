begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(11);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('52100000-0000-4000-8000-000000000001','authenticated','authenticated','secretary-021@example.test','x',now(),'{}','{}',now(),now()),
 ('52100000-0000-4000-8000-000000000002','authenticated','authenticated','adjunct-021@example.test','x',now(),'{}','{}',now(),now()),
 ('52100000-0000-4000-8000-000000000003','authenticated','authenticated','candidate-021@example.test','x',now(),'{}','{}',now(),now()),
 ('52100000-0000-4000-8000-000000000004','authenticated','authenticated','treasurer-021@example.test','x',now(),'{}','{}',now(),now());

create temporary table adjunct_fixture_org(id uuid);
create temporary table adjunct_fixture_app(id uuid);
create temporary table adjunct_fixture_delegation(id uuid);
create temporary table adjunct_fixture_decision(id uuid);
grant select,insert on adjunct_fixture_org,adjunct_fixture_app,adjunct_fixture_delegation,adjunct_fixture_decision to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000001',true);
insert into adjunct_fixture_org select public.create_organization('Secretary adjunct authority test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52100000-0000-4000-8000-000000000004','active',current_date,'52100000-0000-4000-8000-000000000001' from adjunct_fixture_org;
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'52100000-0000-4000-8000-000000000004','treasurer',current_date,'52100000-0000-4000-8000-000000000001' from adjunct_fixture_org;
update public.organizations set verification_status='verified' where id=(select id from adjunct_fixture_org);
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'52100000-0000-4000-8000-000000000001','secretary',current_date,'52100000-0000-4000-8000-000000000001'
from adjunct_fixture_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52100000-0000-4000-8000-000000000002','active',current_date,'52100000-0000-4000-8000-000000000001'
from adjunct_fixture_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000003',true);
insert into adjunct_fixture_app select public.submit_organization_membership_application((select id from adjunct_fixture_org));
reset role;

insert into public.organization_adjunct_delegations(
 organization_id,titular_assignment_id,adjunct_account_id,assigned_by_account_id,assigned_on
)
select o.id,a.id,'52100000-0000-4000-8000-000000000002','52100000-0000-4000-8000-000000000001',current_date
from adjunct_fixture_org o join public.organization_office_assignments a
 on a.organization_id=o.id and a.office_code='secretary' and a.status='active';
insert into adjunct_fixture_delegation
select d.id from public.organization_adjunct_delegations d
where d.organization_id=(select id from adjunct_fixture_org);

set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 pg_catalog.format('select * from public.get_organization_membership_application_queue(%L)',(select id from adjunct_fixture_org)),
 '42501',null,'appointed but not activated adjunct cannot access the Secretary queue');
reset role;

-- An expired activation is historical evidence, not current authority.
insert into public.organization_adjunct_activations(
 delegation_id,activated_by_account_id,activation_reason,starts_at,ends_at,
 deactivated_by_account_id,deactivation_reason
)
select id,'52100000-0000-4000-8000-000000000001','Expired absence period',
 now()-interval '3 hours',now()-interval '2 hours',
 '52100000-0000-4000-8000-000000000001','Titular returned'
from adjunct_fixture_delegation;
set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 pg_catalog.format('select * from public.get_organization_membership_application_queue(%L)',(select id from adjunct_fixture_org)),
 '42501',null,'expired activation does not authorize the adjunct');
reset role;

-- A future activation must not confer authority before starts_at.
insert into public.organization_adjunct_activations(
 delegation_id,activated_by_account_id,activation_reason,starts_at
)
select id,'52100000-0000-4000-8000-000000000001','Future absence period',now()+interval '2 hours'
from adjunct_fixture_delegation;
set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 pg_catalog.format('select * from public.get_organization_membership_application_queue(%L)',(select id from adjunct_fixture_org)),
 '42501',null,'future activation does not authorize the adjunct early');
reset role;
update public.organization_adjunct_activations
set ends_at=starts_at+interval '1 hour',
    deactivated_by_account_id='52100000-0000-4000-8000-000000000001',
    deactivation_reason='Activation test closed'
where delegation_id=(select id from adjunct_fixture_delegation) and ends_at is null;

insert into public.organization_adjunct_activations(delegation_id,activated_by_account_id,activation_reason,starts_at)
select id,'52100000-0000-4000-8000-000000000001','Secretary temporarily absent',now()-interval '1 minute'
from adjunct_fixture_delegation;

set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000002',true);
select extensions.is(
 (select count(*) from public.get_organization_membership_application_queue((select id from adjunct_fixture_org))),
 1::bigint,'currently activated Secretary Adjunct can access the scoped application queue');
select extensions.is(
 (select count(*) from public.get_organization_membership_admin_list((select id from adjunct_fixture_org))),
 3::bigint,'currently activated Secretary Adjunct can consult the active member list');
select extensions.is(
 public.can_end_organization_membership((select id from adjunct_fixture_org)),
 false,'Secretary Adjunct cannot end a member membership');

insert into adjunct_fixture_decision
select public.record_organization_application_decision_and_admission(
 (select id from adjunct_fixture_app),'approved',current_date,'Conseil d’administration','PV-021',current_date);
reset role;

select extensions.is(
 (select status from public.organization_membership_applications where id=(select id from adjunct_fixture_app)),
 'admitted'::text,'activated adjunct can transcribe a prior approval and register the resulting membership atomically');

select extensions.throws_ok(
 pg_catalog.format(
  'insert into public.organization_adjunct_delegations(organization_id,titular_assignment_id,adjunct_account_id,assigned_by_account_id,assigned_on) select o.id,a.id,%L,%L,current_date from adjunct_fixture_org o join public.organization_office_assignments a on a.organization_id=o.id and a.office_code=''secretary'' and a.status=''active''',
  '52100000-0000-4000-8000-000000000003',
  '52100000-0000-4000-8000-000000000001'
 ),
 '23505',null,'a second active adjunct cannot be appointed for the same Secretary assignment');
select extensions.ok(
 not pg_catalog.has_function_privilege('authenticated','app_private.has_secretary_membership_admin_authority(uuid,uuid)','EXECUTE')
 and exists(select 1 from public.organization_memberships m
   where m.organization_id=(select id from adjunct_fixture_org)
     and m.account_id='52100000-0000-4000-8000-000000000003' and m.status='active'),
 'authorization helper stays private and the admitted candidate receives membership');

select extensions.ok(
 (select
   (pg_catalog.length(definition)-pg_catalog.length(pg_catalog.replace(definition,'secretary.assigned_on<=current_date','')))
     / pg_catalog.length('secretary.assigned_on<=current_date') = 2
   and (pg_catalog.length(definition)-pg_catalog.length(pg_catalog.replace(definition,'d.assigned_on<=current_date','')))
     / pg_catalog.length('d.assigned_on<=current_date') = 1
  from (select pg_catalog.pg_get_functiondef('app_private.has_secretary_membership_admin_authority(uuid,uuid)'::regprocedure) as definition) source),
 'titular Secretary and Secretary Adjunct permissions require effective appointment and delegation dates');

set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000001',true);
select extensions.is(
 (select count(*) from public.get_organization_membership_application_queue((select id from adjunct_fixture_org))),
 0::bigint,'titular Secretary retains queue access after adjunct activation');
reset role;

select * from extensions.finish();
rollback;