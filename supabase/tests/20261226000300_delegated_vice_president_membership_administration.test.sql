-- pgTAP contract for delegated Vice-President membership administration.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(12);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('53910000-0000-4000-8000-000000000001','authenticated','authenticated','president-040@example.test','x',now(),'{}','{}',now(),now()),
 ('53910000-0000-4000-8000-000000000002','authenticated','authenticated','vice-president-040@example.test','x',now(),'{}','{}',now(),now()),
 ('53910000-0000-4000-8000-000000000003','authenticated','authenticated','treasurer-040@example.test','x',now(),'{}','{}',now(),now()),
 ('53910000-0000-4000-8000-000000000004','authenticated','authenticated','member-040@example.test','x',now(),'{}','{}',now(),now());

create temporary table delegated_membership_org(id uuid);
create temporary table delegated_membership_vp(id uuid);
create temporary table delegated_membership_treasurer(id uuid);
create temporary table delegated_membership_target(id uuid);
create temporary table delegated_membership_president(id uuid);
grant select,insert on delegated_membership_org,delegated_membership_vp,delegated_membership_treasurer,delegated_membership_target,delegated_membership_president to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','53910000-0000-4000-8000-000000000001',true);
insert into delegated_membership_org select public.create_organization('Delegated VP membership test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53910000-0000-4000-8000-000000000002','active',current_date,'53910000-0000-4000-8000-000000000001' from delegated_membership_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53910000-0000-4000-8000-000000000003','active',current_date,'53910000-0000-4000-8000-000000000001' from delegated_membership_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53910000-0000-4000-8000-000000000004','active',current_date,'53910000-0000-4000-8000-000000000001' from delegated_membership_org;

insert into delegated_membership_president
select id from public.organization_memberships where organization_id=(select id from delegated_membership_org)
 and account_id='53910000-0000-4000-8000-000000000001';
insert into delegated_membership_target
select id from public.organization_memberships where organization_id=(select id from delegated_membership_org)
 and account_id='53910000-0000-4000-8000-000000000004';

set local role authenticated;
select set_config('request.jwt.claim.sub','53910000-0000-4000-8000-000000000001',true);
insert into delegated_membership_vp
select public.assign_organization_application_responsibility(
 (select id from delegated_membership_org),'53910000-0000-4000-8000-000000000002','vice_president');
insert into delegated_membership_treasurer
select public.assign_organization_application_responsibility(
 (select id from delegated_membership_org),'53910000-0000-4000-8000-000000000003','treasurer');
reset role;

insert into public.organization_presidential_delegations(
 organization_id,vice_president_assignment_id,activation_source,activated_by_account_id,
 activation_reason,starts_at
)
select id,(select id from delegated_membership_vp),'president_request',
 '53910000-0000-4000-8000-000000000001','Delegation de test',pg_catalog.statement_timestamp()
from delegated_membership_org;
update public.organizations set verification_status='verified' where id=(select id from delegated_membership_org);

set local role authenticated;
select set_config('request.jwt.claim.sub','53910000-0000-4000-8000-000000000002',true);
select extensions.is(
 (select member_email from public.get_organization_membership_admin_list((select id from delegated_membership_org)) where account_id='53910000-0000-4000-8000-000000000004'),
 null::text,'member email is hidden from the Organization unless explicitly shared'
);
reset role;
insert into public.archer_profile_visibility(account_id,field_key,enabled_audiences)
values('53910000-0000-4000-8000-000000000004','contact_email',array['affiliated_organization']::text[]);
set local role authenticated;
select set_config('request.jwt.claim.sub','53910000-0000-4000-8000-000000000002',true);
select extensions.is(
 (select member_email from public.get_organization_membership_admin_list((select id from delegated_membership_org)) where account_id='53910000-0000-4000-8000-000000000004'),
 'member-040@example.test'::text,'member email is visible after explicit Organization sharing consent'
);
select extensions.is(
 public.get_organization_member_private_profile((select id from delegated_membership_org),'53910000-0000-4000-8000-000000000004')->>'email',
 'member-040@example.test','private profile RPC returns only the consented contact email'
);
select extensions.is(
 (select count(*) from public.get_organization_membership_admin_list((select id from delegated_membership_org))),
 4::bigint,'the delegated Vice-President can list active organization members'
);
select extensions.is(
 public.can_end_organization_membership((select id from delegated_membership_org)),
 true,'the delegated Vice-President can end member memberships during the delegation'
);
select extensions.lives_ok(
 pg_catalog.format('select public.end_organization_membership_by_president(%L,%L,%L)',
  (select id from delegated_membership_org),(select id from delegated_membership_target),
  'Fin adhesion par Vice-president delegue'),
 'the delegated Vice-President can end another member membership'
);
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_membership_by_president(%L,%L,%L)',
  (select id from delegated_membership_org),(select id from delegated_membership_president),
  'Tentative sur le President'),
 '42501',null,'the delegated Vice-President cannot end the President membership'
);
reset role;

select extensions.ok(
 exists(select 1 from public.organization_membership_events
  where membership_id=(select id from delegated_membership_target)
   and event_type='membership_ended'
   and metadata->>'ended_by_president'='false'
   and metadata->>'ended_by_delegated_vice_president'='true'),
 'the membership event records delegated Vice-President authority accurately'
);select extensions.is(
 (select member_email from public.get_organization_membership_events((select id from delegated_membership_org),200)
  where account_id='53910000-0000-4000-8000-000000000004' and event_type='membership_ended' limit 1),
 'member-040@example.test'::text,'membership history exposes member email only while explicit sharing consent remains enabled'
);
select extensions.is(
 (select actor_email from public.get_organization_membership_events((select id from delegated_membership_org),200)
  where account_id='53910000-0000-4000-8000-000000000004' and event_type='membership_ended' limit 1),
 null::text,'membership history does not expose the acting officer private email'
);


update public.organization_presidential_delegations
set ends_at=pg_catalog.statement_timestamp()+interval '1 second',
    ended_by_account_id='53910000-0000-4000-8000-000000000001',
    end_reason='Fin de test'
where organization_id=(select id from delegated_membership_org);

set local role authenticated;
select set_config('request.jwt.claim.sub','53910000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 pg_catalog.format('select * from public.get_organization_membership_admin_list(%L)',
  (select id from delegated_membership_org)),
 '42501',null,'the Vice-President loses membership administration when delegation ends'
);
select extensions.is(
 public.can_end_organization_membership((select id from delegated_membership_org)),
 false,'the Vice-President loses membership termination authority when delegation ends'
);
reset role;

select * from extensions.finish();
rollback;
