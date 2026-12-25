begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(15);

select extensions.ok(
 (select pg_catalog.bool_and(p.prosecdef and p.proconfig @> array['search_path=""'])
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('record_organization_membership_decision','record_organization_membership','renew_organization_membership','resign_from_organization')),
 'all four workflow RPCs are SECURITY DEFINER with empty search_path');
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.record_organization_membership_decision(uuid,uuid,text,text,date,text,text)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.record_organization_membership(uuid,uuid,date,uuid)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.renew_organization_membership(uuid,uuid,date,text)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.resign_from_organization(uuid,date)','EXECUTE'),
 'authenticated users can call the scoped workflow RPCs');
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.record_organization_membership_decision(uuid,uuid,text,text,date,text,text)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.record_organization_membership(uuid,uuid,date,uuid)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.renew_organization_membership(uuid,uuid,date,text)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.resign_from_organization(uuid,date)','EXECUTE'),
 'anonymous users cannot call workflow RPCs');

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('51400000-0000-4000-8000-000000000001','authenticated','authenticated','secretary@example.test','x',now(),'{}','{}',now(),now()),
 ('51400000-0000-4000-8000-000000000002','authenticated','authenticated','member@example.test','x',now(),'{}','{}',now(),now());
create temporary table wf_org(id uuid);
create temporary table wf_decision(id uuid);
create temporary table wf_member(id uuid);
grant select,insert on wf_org,wf_decision,wf_member to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','51400000-0000-4000-8000-000000000001',true);
insert into wf_org select public.create_organization('Membership workflow test');
reset role;

insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'51400000-0000-4000-8000-000000000001','secretary',current_date,'51400000-0000-4000-8000-000000000001' from wf_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','51400000-0000-4000-8000-000000000001',true);
insert into wf_decision select public.record_organization_membership_decision(
 (select id from wf_org),'51400000-0000-4000-8000-000000000002',
 'initial_admission','approved',current_date,'Conseil d’administration','PV-2026-01');
insert into wf_member select public.record_organization_membership(
 (select id from wf_org),'51400000-0000-4000-8000-000000000002',current_date,(select id from wf_decision));
reset role;

select extensions.is((select count(*) from public.organization_memberships m join wf_member w on w.id=m.id where m.status='active'),1::bigint,
 'Secretary records an active membership after approved prior decision');
select extensions.is((select recorded_by_account_id from public.organization_membership_decisions where id=(select id from wf_decision)),
 '51400000-0000-4000-8000-000000000001'::uuid,'decision record identifies the transcribing Secretary');
select extensions.is((select source_kind from public.organization_membership_events where membership_id=(select id from wf_member) and event_type='membership_recorded'),
 'collegial_decision','initial admission history is linked to collegial decision evidence');

set local role authenticated;
select set_config('request.jwt.claim.sub','51400000-0000-4000-8000-000000000001',true);
select public.renew_organization_membership((select id from wf_org),'51400000-0000-4000-8000-000000000002',current_date,'Renewal with no contrary decision');
reset role;
select extensions.is((select count(*) from public.organization_membership_events where membership_id=(select id from wf_member) and event_type='membership_renewed'),1::bigint,
 'renewal proceeds without a new decision when no contrary decision exists');

set local role authenticated;
select set_config('request.jwt.claim.sub','51400000-0000-4000-8000-000000000001',true);
select public.record_organization_membership_decision((select id from wf_org),'51400000-0000-4000-8000-000000000002',
 'renewal','refused',current_date,'Conseil d’administration','PV-2026-02');
select extensions.throws_ok(
 pg_catalog.format('select public.renew_organization_membership(%L,%L,current_date,null)',(select id from wf_org),'51400000-0000-4000-8000-000000000002'),
 '42501',null,'latest contrary renewal decision blocks renewal');
reset role;

select extensions.is((select status from public.organization_memberships where id=(select id from wf_member)),
 'active','a refused renewal decision does not itself terminate membership');

-- The resigning member is also the Treasurer and has appointed an adjunct
-- whose temporary activation must be closed before the titular office ends.
insert into public.organization_office_assignments(
 organization_id,account_id,office_code,assigned_on,assigned_by_account_id
) values (
 (select id from wf_org),'51400000-0000-4000-8000-000000000002',
 'treasurer',current_date,'51400000-0000-4000-8000-000000000001'
);
create temporary table wf_delegation(id uuid);
create temporary table wf_activation(id uuid);
grant select,insert on wf_delegation,wf_activation to authenticated;
insert into wf_delegation
select d.id
from public.organization_adjunct_delegations d
where false;

insert into public.organization_adjunct_delegations(
 organization_id,titular_assignment_id,adjunct_account_id,
 assigned_by_account_id,assigned_on
)
select (select id from wf_org),a.id,'51400000-0000-4000-8000-000000000001',
 '51400000-0000-4000-8000-000000000002',current_date
from public.organization_office_assignments a
where a.organization_id=(select id from wf_org)
  and a.account_id='51400000-0000-4000-8000-000000000002'
  and a.office_code='treasurer' and a.status='active'
returning id;

insert into wf_delegation
select d.id from public.organization_adjunct_delegations d
where d.organization_id=(select id from wf_org)
  and d.adjunct_account_id='51400000-0000-4000-8000-000000000001'
  and d.status='active';

set local role authenticated;
select set_config('request.jwt.claim.sub','51400000-0000-4000-8000-000000000002',true);
insert into wf_activation
select public.activate_organization_adjunct(
 (select id from wf_delegation),
 'Temporary coverage before titular resignation',
 now() - interval '1 hour'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','51400000-0000-4000-8000-000000000002',true);
select public.resign_from_organization((select id from wf_org),current_date);
reset role;

select extensions.is((select status from public.organization_memberships where id=(select id from wf_member)),
 'ended','member can resign through their own authenticated declaration');
select extensions.is((select source_kind from public.organization_membership_events where membership_id=(select id from wf_member) and event_type='resignation_recorded'),
 'member_declaration','resignation history records the member declaration as its source');
select extensions.is((select status from public.organization_office_assignments
 where organization_id=(select id from wf_org) and account_id='51400000-0000-4000-8000-000000000002'
 and office_code='treasurer'),
 'ended','resignation automatically ends the member’s statutory Treasurer office');
select extensions.is((select status from public.organization_adjunct_delegations where id=(select id from wf_delegation)),
 'ended','resignation ends adjunct appointments dependent on the resigning titular');
select extensions.ok((select ends_at is not null and deactivated_by_account_id='51400000-0000-4000-8000-000000000002'
 from public.organization_adjunct_activations where id=(select id from wf_activation)),
 'resignation closes the titular’s open adjunct activation before ending the appointment');

select extensions.ok(
 not pg_catalog.has_table_privilege('authenticated','public.organization_memberships','INSERT')
 and not pg_catalog.has_table_privilege('authenticated','public.organization_memberships','UPDATE')
 and not pg_catalog.has_table_privilege('authenticated','public.organization_membership_events','INSERT')
 and not pg_catalog.has_table_privilege('authenticated','public.organization_membership_decisions','INSERT'),
 'workflow RPCs do not grant direct browser write access to membership registers');

select * from extensions.finish();
rollback;
