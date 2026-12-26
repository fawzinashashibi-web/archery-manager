begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('57000000-0000-4000-8000-000000000001','authenticated','authenticated','founder-default-access@example.test','x',now(),'{}','{}',now(),now()),
 ('57000000-0000-4000-8000-000000000002','authenticated','authenticated','member-default-access@example.test','x',now(),'{}','{}',now(),now());

create temporary table default_access_org(id uuid);
create temporary table default_access_membership(id uuid);
grant select,insert on default_access_org,default_access_membership to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000001',true);
insert into default_access_org values(public.create_organization('Default membership access'));
reset role;

insert into public.organization_memberships(
 organization_id,account_id,status,joined_on,created_by_account_id
)
select id,'57000000-0000-4000-8000-000000000002','active',current_date,
 '57000000-0000-4000-8000-000000000001'
from default_access_org;

insert into default_access_membership
select id from public.organization_memberships
where organization_id=(select id from default_access_org)
 and account_id='57000000-0000-4000-8000-000000000002';

select extensions.ok(
 app_private.has_organization_member_space_access(
  (select id from default_access_org),'57000000-0000-4000-8000-000000000002'
 ),
 'A newly recorded active membership automatically receives effective space access'
);
select extensions.is(
 (select count(*) from public.organization_member_access_events
  where membership_id=(select id from default_access_membership)
   and event_type='access_granted'),1::bigint,
 'Automatic provisioning writes one auditable access-granted event'
);
select set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000002',true);
select extensions.is(
 (select count(*) from public.get_my_organizations()),1::bigint,
 'An ordinary active member can select the Organization space without an application responsibility'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000001',true);
select public.manage_organization_member_access(
 (select id from default_access_org),(select id from default_access_membership),
 'suspend','Suspension administrative de vérification'
);
reset role;

select extensions.ok(
 not app_private.has_organization_member_space_access(
  (select id from default_access_org),'57000000-0000-4000-8000-000000000002'
 ),
 'A governance suspension overrides the default access grant'
);
select extensions.ok(
 (select status='active' from public.organization_memberships
  where id=(select id from default_access_membership)),
 'Suspending space access does not end the underlying membership'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','57000000-0000-4000-8000-000000000001',true);
select public.manage_organization_member_access(
 (select id from default_access_org),(select id from default_access_membership),
 'reactivate','Rétablissement administratif après vérification'
);
select public.manage_organization_member_access(
 (select id from default_access_org),(select id from default_access_membership),
 'revoke','Retrait définitif de l’accès à cet espace'
);
reset role;

select extensions.ok(
 not app_private.has_organization_member_space_access(
  (select id from default_access_org),'57000000-0000-4000-8000-000000000002'
 ),
 'A revoked access remains ineffective'
);

update public.organization_memberships
set updated_at=pg_catalog.clock_timestamp()
where id=(select id from default_access_membership);

select extensions.ok(
 not app_private.has_organization_member_space_access(
  (select id from default_access_org),'57000000-0000-4000-8000-000000000002'
 ),
 'An unrelated membership update never silently recreates revoked access'
);
select extensions.is(
 (select count(*) from public.organization_member_access_events
  where membership_id=(select id from default_access_membership)),4::bigint,
 'Initial grant, suspension, reactivation and revocation remain in the audit history'
);

select * from extensions.finish();
rollback;
