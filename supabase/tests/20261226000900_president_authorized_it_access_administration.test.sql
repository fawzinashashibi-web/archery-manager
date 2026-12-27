-- pgTAP contract for explicit President-controlled IT access administration.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(16);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('54900000-0000-4000-8000-000000000001','authenticated','authenticated','president-047@example.test','x',now(),'{}','{}',now(),now()),
 ('54900000-0000-4000-8000-000000000002','authenticated','authenticated','it-manager-047@example.test','x',now(),'{}','{}',now(),now());

create temporary table it_access_orgs(code text,id uuid);
create temporary table it_access_assignment(id uuid);
create temporary table it_access_authorization(id uuid);
grant select,insert on it_access_orgs,it_access_assignment,it_access_authorization to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000001',true);
insert into it_access_orgs values
 ('primary',public.create_organization('IT access authorization test')),
 ('other',public.create_organization('Separate organization boundary test'));
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'54900000-0000-4000-8000-000000000002','active',current_date,'54900000-0000-4000-8000-000000000001'
from it_access_orgs where code='primary';

set local role authenticated;
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000001',true);
insert into it_access_assignment
select public.assign_organization_application_responsibility(
 (select id from it_access_orgs where code='primary'),
 '54900000-0000-4000-8000-000000000002','it_manager'
);
reset role;

select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000002',true);
select extensions.ok(
 not app_private.has_organization_technical_permission((select id from it_access_orgs where code='primary'),'manage_access'),
 'IT Manager has no access-administration authority before explicit approval'
);
select extensions.ok(
 not pg_catalog.has_table_privilege('authenticated','public.organization_it_access_administration_authorizations','select'),
 'Authorization history is not directly readable by authenticated clients'
);
select extensions.throws_ok(
 pg_catalog.format('select public.get_organization_it_access_administration_status(%L)',
  (select id from it_access_orgs where code='primary')),
 '42501',null,'IT Manager cannot inspect authorization status before approval'
);
select extensions.throws_ok(
 pg_catalog.format('select public.set_organization_it_access_administration_authorization(%L,false,%L)',
  (select id from it_access_orgs where code='primary'),'Tentative non autorisée'),
 '42501',null,'IT Manager cannot grant or revoke their own access-administration authority'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000001',true);
insert into it_access_authorization
select public.set_organization_it_access_administration_authorization(
 (select id from it_access_orgs where code='primary'),true,'Autorisation explicite du Président pour la gestion des accès de cette Organisation'
);
reset role;

select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000002',true);
select extensions.ok(
 app_private.has_organization_technical_permission((select id from it_access_orgs where code='primary'),'manage_access'),
 'IT Manager receives access-administration authority only after President approval'
);
select extensions.ok(
 (public.get_organization_it_access_administration_status((select id from it_access_orgs where code='primary'))->>'authorized')::boolean,
 'Authorized IT Manager can inspect the status of their own authorization'
);
select extensions.ok(
 not app_private.has_organization_technical_permission((select id from it_access_orgs where code='other'),'manage_access'),
 'IT Manager authorization does not extend to another Organization'
);
set local role authenticated;
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000001',true);
select public.manage_organization_member_access(
 (select id from it_access_orgs where code='primary'),
 (select id from public.organization_memberships
  where organization_id=(select id from it_access_orgs where code='primary')
    and account_id='54900000-0000-4000-8000-000000000002'),
 'suspend','Test de suspension de l’accès du responsable informatique');
reset role;
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000002',true);
select extensions.ok(
 not app_private.has_organization_technical_permission((select id from it_access_orgs where code='primary'),'manage_access'),
 'an authorized IT Manager loses access-administration rights when their space access is suspended'
);
select extensions.throws_ok(
 pg_catalog.format('select public.get_organization_it_access_administration_status(%L)',
  (select id from it_access_orgs where code='primary')),
 '42501',null,
 'a suspended IT Manager cannot inspect their access-administration authorization status'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000001',true);
select public.manage_organization_member_access(
 (select id from it_access_orgs where code='primary'),
 (select id from public.organization_memberships
  where organization_id=(select id from it_access_orgs where code='primary')
    and account_id='54900000-0000-4000-8000-000000000002'),
 'reactivate','Rétablissement de l’accès après le test');
reset role;
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000002',true);
select extensions.ok(
 app_private.has_organization_technical_permission((select id from it_access_orgs where code='primary'),'manage_access'),
 'the explicitly authorized IT Manager regains access-administration rights after access reactivation'
);

select extensions.throws_ok(
 pg_catalog.format('select public.set_organization_it_access_administration_authorization(%L,true,%L)',
  (select id from it_access_orgs where code='primary'),'Tentative de renouvellement non autorisée'),
 '42501',null,'IT Manager cannot renew or expand their own authorization'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000001',true);
select extensions.is(
 public.set_organization_it_access_administration_authorization(
  (select id from it_access_orgs where code='primary'),false,'Retrait de l’autorisation par le Président'),
 (select id from it_access_authorization),
 'President can revoke the explicit IT access-administration authorization'
);
reset role;

select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000001',true);
select extensions.ok(
 not (public.get_organization_it_access_administration_status((select id from it_access_orgs where code='primary'))->>'authorized')::boolean,
 'President can verify that the authorization is no longer active'
);
select set_config('request.jwt.claim.sub','54900000-0000-4000-8000-000000000002',true);
select extensions.ok(
 not app_private.has_organization_technical_permission((select id from it_access_orgs where code='primary'),'manage_access'),
 'IT Manager loses access-administration authority immediately after revocation'
);
select extensions.ok(
 exists (
  select 1 from public.organization_it_access_administration_authorizations a
  where a.id=(select id from it_access_authorization)
    and a.status='ended'
    and a.ended_by_account_id='54900000-0000-4000-8000-000000000001'
 ),
 'Authorization history preserves the President as revoking actor'
);
select extensions.is(
 (select count(*) from public.audit_events
  where resource_type='organization' and resource_id=(select id from it_access_orgs where code='primary')
   and action in ('organization.it_access_administration.authorized','organization.it_access_administration.revoked')),
 2::bigint,
 'grant and revocation are both recorded in the append-only audit log'
);

select * from extensions.finish();
rollback;
