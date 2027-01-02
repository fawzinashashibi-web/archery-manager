-- pgTAP contract for delegated Vice-President responsibility management.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(11);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('53900000-0000-4000-8000-000000000001','authenticated','authenticated','president-039@example.test','x',now(),'{}','{}',now(),now()),
 ('53900000-0000-4000-8000-000000000002','authenticated','authenticated','vice-president-039@example.test','x',now(),'{}','{}',now(),now()),
 ('53900000-0000-4000-8000-000000000003','authenticated','authenticated','member-039@example.test','x',now(),'{}','{}',now(),now());

create temporary table delegated_org(id uuid);
create temporary table vp_assignment(id uuid);
create temporary table nominee_assignment(id uuid);
create temporary table president_assignment(id uuid);
grant select,insert on delegated_org,vp_assignment,nominee_assignment,president_assignment to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','53900000-0000-4000-8000-000000000001',true);
insert into delegated_org select public.create_organization('Delegated VP test');
reset role;
insert into president_assignment
select a.id from public.organization_office_assignments a
where a.organization_id=(select id from delegated_org)
  and a.office_code='president' and a.status='active';

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53900000-0000-4000-8000-000000000002','active',current_date,'53900000-0000-4000-8000-000000000001' from delegated_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53900000-0000-4000-8000-000000000003','active',current_date,'53900000-0000-4000-8000-000000000001' from delegated_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','53900000-0000-4000-8000-000000000001',true);
insert into vp_assignment
select public.assign_organization_application_responsibility(
 (select id from delegated_org),'53900000-0000-4000-8000-000000000002','vice_president');
reset role;

insert into public.organization_presidential_delegations(
 organization_id,vice_president_assignment_id,activation_source,activated_by_account_id,
 activation_reason,starts_at
)
select id,(select id from vp_assignment),'president_request',
 '53900000-0000-4000-8000-000000000001','Delegation de test',pg_catalog.statement_timestamp()
from delegated_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','53900000-0000-4000-8000-000000000002',true);
select extensions.lives_ok(
 pg_catalog.format('select public.get_organization_responsibility_management(%L)',(select id from delegated_org)),
 'the Vice-President can consult responsibility management during an active presidential delegation'
);
select extensions.throws_ok(
 pg_catalog.format('select public.assign_organization_application_responsibility(%L,%L,%L)',
  (select id from delegated_org),'53900000-0000-4000-8000-000000000003','vice_president'),
 '42501',null,'the delegated Vice-President cannot replace their own designation'
);
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_application_responsibility(%L,%L,%L)',
  (select id from delegated_org),(select id from vp_assignment),'Tentative interdite'),
 '42501',null,'the delegated Vice-President cannot revoke their own designation'
);
select extensions.throws_ok(
 pg_catalog.format('select public.assign_organization_application_responsibility(%L,%L,%L)',
  (select id from delegated_org),'53900000-0000-4000-8000-000000000002','secretary'),
 '42501',null,'the delegated Vice-President cannot grant themselves another responsibility'
);
insert into nominee_assignment
select public.assign_organization_application_responsibility(
 (select id from delegated_org),'53900000-0000-4000-8000-000000000003','secretary');
reset role;
select extensions.ok(
 exists(select 1 from public.organization_office_assignments where id=(select id from nominee_assignment) and account_id='53900000-0000-4000-8000-000000000003'),
 'the delegated Vice-President can nominate an active member'
);
set local role authenticated;
select set_config('request.jwt.claim.sub','53900000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_application_responsibility(%L,%L,%L)',
  (select id from delegated_org),(select id from nominee_assignment),'Tentative interdite'),
 '42501',null,'the delegated Vice-President cannot revoke another responsibility'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','53900000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 pg_catalog.format('select public.end_organization_application_responsibility(%L,%L,%L)',
  (select id from delegated_org),(select id from nominee_assignment),'Fin de mission par President'),
 'the active President can revoke another responsibility'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','53900000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_application_responsibility(%L,%L,%L)',
  (select id from delegated_org),
  (select id from president_assignment),
  'Tentative interdite'),
 '42501',null,'the delegated Vice-President cannot revoke the President'
);
reset role;

update public.organization_presidential_delegations
set ends_at=pg_catalog.statement_timestamp()+interval '1 second',
    ended_by_account_id='53900000-0000-4000-8000-000000000001',
    end_reason='Fin de test'
where organization_id=(select id from delegated_org);

set local role authenticated;
select set_config('request.jwt.claim.sub','53900000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 pg_catalog.format('select public.get_organization_responsibility_management(%L)',(select id from delegated_org)),
 '42501',null,'the Vice-President loses presidential powers when delegation ends'
);
reset role;

select extensions.ok(
 not app_private.organization_actor_has_presidential_authority((select id from delegated_org)),
 'ended delegation no longer grants presidential authority'
);
select extensions.ok(
 exists(select 1 from public.organization_office_assignments where id=(select id from nominee_assignment) and status='ended'),
 'revoked responsibility remains in the historical register'
);
select * from extensions.finish();
rollback;
