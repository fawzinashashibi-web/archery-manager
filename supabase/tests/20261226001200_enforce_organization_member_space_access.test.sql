begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(18);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('56000000-0000-4000-8000-000000000001','authenticated','authenticated','founder-access@example.test','x',now(),'{}','{}',now(),now()),
 ('56000000-0000-4000-8000-000000000002','authenticated','authenticated','it-space@example.test','x',now(),'{}','{}',now(),now()),
 ('56000000-0000-4000-8000-000000000003','authenticated','authenticated','member-space@example.test','x',now(),'{}','{}',now(),now()),
 ('56000000-0000-4000-8000-000000000004','authenticated','authenticated','other-org-founder@example.test','x',now(),'{}','{}',now(),now());

create temporary table access_enforcement_org(id uuid);
create temporary table access_enforcement_other_org(id uuid);
create temporary table access_enforcement_it_membership(id uuid);
create temporary table access_enforcement_member_membership(id uuid);
grant select,insert on access_enforcement_org,access_enforcement_other_org,access_enforcement_it_membership,access_enforcement_member_membership to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000001',true);
insert into access_enforcement_org values(public.create_organization('Effective access enforcement'));
reset role;

select extensions.ok(
 app_private.has_organization_member_space_access((select id from access_enforcement_org),'56000000-0000-4000-8000-000000000001'),
 'Organization founder receives an initial active space grant automatically'
);
select extensions.ok(
 app_private.organization_actor_has_presidential_authority((select id from access_enforcement_org)),
 'Founding President retains presidential authority through the initial grant'
);
select extensions.is(
 (select count(*) from public.get_my_organizations()),1::bigint,
 'Founder sees the newly created Organization in the personal space picker'
);

-- A second founder creates an unrelated Organization. Possessing an active
-- grant in the first Organization must never imply access to this second one.
set local role authenticated;
select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000004',true);
insert into access_enforcement_other_org
select public.create_organization('Unrelated isolated Organization');
reset role;

select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000001',true);
select extensions.ok(
 not app_private.has_organization_member_space_access(
   (select id from access_enforcement_other_org),'56000000-0000-4000-8000-000000000001'
 ),
 'An active grant in one Organization never grants access to another Organization'
);
select extensions.is(
 (select count(*) from public.get_my_organizations()),1::bigint,
 'The personal space picker never exposes an unrelated Organization'
);

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'56000000-0000-4000-8000-000000000002','active',current_date,'56000000-0000-4000-8000-000000000001'
from access_enforcement_org;
insert into access_enforcement_it_membership
select id from public.organization_memberships
where organization_id=(select id from access_enforcement_org) and account_id='56000000-0000-4000-8000-000000000002';
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'56000000-0000-4000-8000-000000000003','active',current_date,'56000000-0000-4000-8000-000000000001'
from access_enforcement_org;
insert into access_enforcement_member_membership
select id from public.organization_memberships
where organization_id=(select id from access_enforcement_org) and account_id='56000000-0000-4000-8000-000000000003';

select extensions.ok(
 app_private.has_organization_member_space_access((select id from access_enforcement_org),'56000000-0000-4000-8000-000000000002'),
 'Every newly activated membership receives its initial Organization space grant'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000001',true);
select public.assign_organization_application_responsibility((select id from access_enforcement_org),
 '56000000-0000-4000-8000-000000000002','it_manager');
select public.set_organization_it_access_administration_authorization((select id from access_enforcement_org),
 true,'Autorisation explicite du Président pour gérer les accès');
reset role;

select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000002',true);
select extensions.ok(
 app_private.has_organization_technical_permission((select id from access_enforcement_org),'manage_access'),
 'Authorized IT Manager with an active space grant can administer member access'
);
select extensions.ok(
 app_private.organization_it_manager_has_access_administration_authorization((select id from access_enforcement_org)),
 'IT authorization is effective only for the current authorized IT Manager'
);
select extensions.ok(
 not app_private.organization_actor_has_presidential_authority((select id from access_enforcement_org)),
 'IT Manager never inherits presidential authority'
);
select extensions.ok(
 not app_private.has_organization_financial_permission((select id from access_enforcement_org),'view'),
 'IT Manager without a financial office cannot view financial data'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000002',true);
reset role;

select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000003',true);
select extensions.ok(
 app_private.has_organization_member_space_access((select id from access_enforcement_org),'56000000-0000-4000-8000-000000000003'),
 'Explicitly granted member receives effective Organization space access'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000002',true);
select public.manage_organization_member_access((select id from access_enforcement_org),(select id from access_enforcement_member_membership),
 'suspend','Suspension du compte espace demandée');
reset role;

select extensions.ok(
 not app_private.has_organization_member_space_access((select id from access_enforcement_org),'56000000-0000-4000-8000-000000000003'),
 'Suspension immediately removes effective Organization space access'
);
select extensions.ok(
 (select status='active' from public.organization_memberships where id=(select id from access_enforcement_member_membership)),
 'Suspension leaves the underlying membership active'
);
select extensions.ok(
 not app_private.has_organization_financial_permission((select id from access_enforcement_org),'view'),
 'A suspended member cannot retain financial access through an application role'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000002',true);
select public.manage_organization_member_access((select id from access_enforcement_org),(select id from access_enforcement_member_membership),
 'reactivate','Rétablissement de l’accès');
reset role;

select extensions.ok(
 app_private.has_organization_member_space_access((select id from access_enforcement_org),'56000000-0000-4000-8000-000000000003'),
 'Reactivation restores effective Organization space access'
);
set local role authenticated;
select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000001',true);
select public.end_organization_membership_by_president(
 (select id from access_enforcement_org),
 (select id from access_enforcement_member_membership),
 'Fin de l’adhésion de test',
 current_date,
 'Référence de test de clôture'
);
reset role;

select extensions.ok(
 not app_private.has_organization_member_space_access((select id from access_enforcement_org),'56000000-0000-4000-8000-000000000003')
 and (select status='ended' from public.organization_memberships where id=(select id from access_enforcement_member_membership)),
 'Ending membership immediately removes effective Organization space access'
);
select set_config('request.jwt.claim.sub','56000000-0000-4000-8000-000000000003',true);
select extensions.is(
 (select count(*) from public.get_my_organizations()),0::bigint,
 'A former member no longer sees the Organization in their personal space picker'
);
select extensions.ok(
 (select status='active' from public.user_accounts where id='56000000-0000-4000-8000-000000000003'),
 'Ending membership does not close or suspend the personal account'
);


select * from extensions.finish();
rollback;
