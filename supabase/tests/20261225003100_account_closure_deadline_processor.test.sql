-- pgTAP contract for reminders, deadline processing and governance recovery holds.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(15);

select extensions.ok(
 exists(select 1 from cron.job where jobname='archery-manager-account-closure' and schedule='0 * * * *'),
 'the daily account closure processor is scheduled in pg_cron'
);
select extensions.ok(
 not pg_catalog.has_function_privilege('authenticated','app_private.process_account_closure_requests()','EXECUTE'),
 'authenticated users cannot invoke the scheduled processor directly'
);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('53100000-0000-4000-8000-000000000001','authenticated','authenticated','deadline-president-one@example.test','x',now(),'{}','{}',now(),now()),
 ('53100000-0000-4000-8000-000000000002','authenticated','authenticated','deadline-secretary-one@example.test','x',now(),'{}','{}',now(),now()),
 ('53100000-0000-4000-8000-000000000003','authenticated','authenticated','deadline-president-two@example.test','x',now(),'{}','{}',now(),now()),
 ('53100000-0000-4000-8000-000000000004','authenticated','authenticated','deadline-secretary-two@example.test','x',now(),'{}','{}',now(),now()),
 ('53100000-0000-4000-8000-000000000005','authenticated','authenticated','deadline-treasurer-two@example.test','x',now(),'{}','{}',now(),now()),
 ('53100000-0000-4000-8000-000000000006','authenticated','authenticated','deadline-president-three@example.test','x',now(),'{}','{}',now(),now()),
 ('53100000-0000-4000-8000-000000000007','authenticated','authenticated','deadline-secretary-three@example.test','x',now(),'{}','{}',now(),now()),
 ('53100000-0000-4000-8000-000000000008','authenticated','authenticated','deadline-treasurer-three@example.test','x',now(),'{}','{}',now(),now()),
 ('53100000-0000-4000-8000-000000000009','authenticated','authenticated','deadline-vice-president-one@example.test','x',now(),'{}','{}',now(),now());

create temporary table deadline_org_one(id uuid);
create temporary table deadline_org_two(id uuid);
create temporary table deadline_org_three(id uuid);
create temporary table deadline_request_one(id uuid);
create temporary table deadline_request_two(id uuid);
create temporary table deadline_request_three(id uuid);
grant select,insert on deadline_org_one,deadline_org_two,deadline_org_three,
 deadline_request_one,deadline_request_two,deadline_request_three to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000001',true);
insert into deadline_org_one select public.create_organization('Deadline recovery test');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000003',true);
insert into deadline_org_two select public.create_organization('Deadline closure test');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000006',true);
insert into deadline_org_three select public.create_organization('Deadline reminder test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53100000-0000-4000-8000-000000000002','active',current_date,'53100000-0000-4000-8000-000000000001' from deadline_org_one;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53100000-0000-4000-8000-000000000009','active',current_date,'53100000-0000-4000-8000-000000000001' from deadline_org_one;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53100000-0000-4000-8000-000000000004','active',current_date,'53100000-0000-4000-8000-000000000003' from deadline_org_two;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53100000-0000-4000-8000-000000000005','active',current_date,'53100000-0000-4000-8000-000000000003' from deadline_org_two;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53100000-0000-4000-8000-000000000007','active',current_date,'53100000-0000-4000-8000-000000000006' from deadline_org_three;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53100000-0000-4000-8000-000000000008','active',current_date,'53100000-0000-4000-8000-000000000006' from deadline_org_three;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000001',true);
select public.assign_organization_application_responsibility((select id from deadline_org_one),'53100000-0000-4000-8000-000000000002','secretary');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000003',true);
select public.assign_organization_application_responsibility((select id from deadline_org_two),'53100000-0000-4000-8000-000000000004','secretary');
select public.assign_organization_application_responsibility((select id from deadline_org_two),'53100000-0000-4000-8000-000000000005','treasurer');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000006',true);
select public.assign_organization_application_responsibility((select id from deadline_org_three),'53100000-0000-4000-8000-000000000007','secretary');
select public.assign_organization_application_responsibility((select id from deadline_org_three),'53100000-0000-4000-8000-000000000008','treasurer');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000001',true);
select public.assign_organization_application_responsibility((select id from deadline_org_one),'53100000-0000-4000-8000-000000000009','vice_president');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000003',true);
select public.assign_organization_application_responsibility((select id from deadline_org_two),'53100000-0000-4000-8000-000000000004','vice_president');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000006',true);
select public.assign_organization_application_responsibility((select id from deadline_org_three),'53100000-0000-4000-8000-000000000007','vice_president');
reset role;

update public.organizations set verification_status='verified'
where id in ((select id from deadline_org_one),(select id from deadline_org_two),(select id from deadline_org_three));

-- Flush the deferred verification checks while every organization still has
-- its initial two or three managers, then restore deferred behavior for the
-- atomic account-closure transitions exercised below.
set constraints all immediate;
set constraints all deferred;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000002',true);
insert into deadline_request_one select public.request_account_closure(true);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000005',true);
insert into deadline_request_two select public.request_account_closure(true);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53100000-0000-4000-8000-000000000008',true);
insert into deadline_request_three select public.request_account_closure(true);
reset role;

with anchor as (select pg_catalog.clock_timestamp()-interval '31 days' as requested_at)
update public.account_closure_requests r
set requested_at=anchor.requested_at,
    due_at=anchor.requested_at+interval '30 days',
    last_reminder_at=anchor.requested_at
from anchor
where r.id in ((select id from deadline_request_one),(select id from deadline_request_two));

with anchor as (select pg_catalog.clock_timestamp()-interval '8 days' as requested_at)
update public.account_closure_requests r
set requested_at=anchor.requested_at,
    due_at=anchor.requested_at+interval '30 days',
    last_reminder_at=anchor.requested_at
from anchor
where r.id=(select id from deadline_request_three);

select app_private.process_account_closure_requests();
set constraints all immediate;

select extensions.is(
 (select status::text from public.user_accounts where id='53100000-0000-4000-8000-000000000002'),
 'suspended','the account enters veille when its departure would leave only one active manager');
select extensions.is(
 (select status from public.account_closure_requests where id=(select id from deadline_request_one)),
 'suspended','the closure request records the governance recovery hold');
select extensions.ok(
 exists(select 1 from public.organization_governance_recovery_cases
  where organization_id=(select id from deadline_org_one)
   and affected_account_id='53100000-0000-4000-8000-000000000002'
   and status='open'),
 'a governance recovery case is opened for the affected organization');

select extensions.is(
 (select status::text from public.user_accounts where id='53100000-0000-4000-8000-000000000005'),
 'closed','the account closes when two other active managers remain');
select extensions.is(
 (select status from public.account_closure_requests where id=(select id from deadline_request_two)),
 'completed','the request records successful completion');
select extensions.is(
 (select status from public.organization_memberships
  where organization_id=(select id from deadline_org_two)
   and account_id='53100000-0000-4000-8000-000000000005'),
 'ended','the completed closure ends the account holder membership without deleting its history');
select extensions.is(
 (select status from public.organization_office_assignments
  where organization_id=(select id from deadline_org_two)
   and account_id='53100000-0000-4000-8000-000000000005'
   and office_code='treasurer'),
 'ended','the completed closure ends the associated application responsibility');

select extensions.ok(
 exists(select 1 from public.user_notifications
  where recipient_account_id='53100000-0000-4000-8000-000000000002'
   and notification_type='account.suspended_governance_recovery'),
 'the suspended account holder receives the governance recovery notice');
select extensions.ok(
 exists(select 1 from public.user_notifications
  where recipient_account_id='53100000-0000-4000-8000-000000000001'
   and notification_type='organization.governance_recovery_required'),
 'the remaining organization manager receives the governance recovery notice');
select extensions.ok(
 exists(select 1 from public.user_notifications
  where recipient_account_id='53100000-0000-4000-8000-000000000008'
   and notification_type='account.closure_reminder')
 and exists(select 1 from public.user_notifications
  where recipient_account_id='53100000-0000-4000-8000-000000000006'
   and notification_type='account.closure_reminder'),
 'weekly reminders are delivered to the account holder and organization managers');
select extensions.ok(
 (select last_reminder_at > requested_at
  from public.account_closure_requests where id=(select id from deadline_request_three)),
 'the reminder checkpoint advances to prevent duplicate weekly reminders');
select extensions.ok(
 exists(select 1 from public.audit_events
  where actor_user_id='53100000-0000-4000-8000-000000000005'
   and action='account.closure_completed')
 and exists(select 1 from public.audit_events
  where actor_user_id='53100000-0000-4000-8000-000000000002'
   and action='account.suspended_governance_recovery'),
 'closure and suspension outcomes are recorded in the append-only audit trail');
select extensions.ok(
 app_private.organization_has_two_active_managers((select id from deadline_org_two)),
 'the organization retains two distinct active managers after closure completes');

select * from extensions.finish();
rollback;
