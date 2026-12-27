-- pgTAP contract for the 30-day account closure request and notifications.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(14);

select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.request_account_closure(boolean)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.cancel_account_closure_request()','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.get_my_account_closure_request()','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.get_my_notifications(integer)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.mark_my_notification_read(uuid)','EXECUTE'),
 'authenticated users can call the scoped account closure and notification RPCs'
);
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.request_account_closure(boolean)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.cancel_account_closure_request()','EXECUTE'),
 'anonymous users cannot request or cancel account closure'
);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('53000000-0000-4000-8000-000000000001','authenticated','authenticated','closure-president@example.test','x',now(),'{}','{}',now(),now()),
 ('53000000-0000-4000-8000-000000000002','authenticated','authenticated','closure-secretary@example.test','x',now(),'{}','{}',now(),now()),
 ('53000000-0000-4000-8000-000000000003','authenticated','authenticated','closure-treasurer@example.test','x',now(),'{}','{}',now(),now());

create temporary table closure_test_org(id uuid);
create temporary table closure_test_secretary(uuid uuid);
create temporary table closure_test_treasurer(uuid uuid);
create temporary table closure_test_request(uuid uuid);
grant select,insert on closure_test_org,closure_test_secretary,closure_test_treasurer,closure_test_request to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','53000000-0000-4000-8000-000000000001',true);
insert into closure_test_org select public.create_organization('Account closure test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53000000-0000-4000-8000-000000000002','active',current_date,'53000000-0000-4000-8000-000000000001'
from closure_test_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53000000-0000-4000-8000-000000000003','active',current_date,'53000000-0000-4000-8000-000000000001'
from closure_test_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','53000000-0000-4000-8000-000000000001',true);
insert into closure_test_secretary
select public.assign_organization_application_responsibility(
 (select id from closure_test_org),'53000000-0000-4000-8000-000000000002','secretary');
insert into closure_test_treasurer
select public.assign_organization_application_responsibility(
 (select id from closure_test_org),'53000000-0000-4000-8000-000000000003','treasurer');
reset role;

update public.organizations set verification_status='verified'
where id=(select id from closure_test_org);

set local role authenticated;
select set_config('request.jwt.claim.sub','53000000-0000-4000-8000-000000000003',true);
select extensions.throws_ok(
 'select public.request_account_closure(false)',
 '22023',
 'The account-closure policy must be explicitly acknowledged',
 'the database rejects a closure request without the second acknowledgement'
);
insert into closure_test_request select public.request_account_closure(true);
reset role;

select extensions.is(
 (select status::text from public.user_accounts where id='53000000-0000-4000-8000-000000000003'),
 'active','the account remains fully active during the 30-day notice period');
select extensions.is(
 (select status from public.account_closure_requests where id=(select uuid from closure_test_request)),
 'pending','the closure request is recorded as pending');
select extensions.is(
 (select due_at-requested_at from public.account_closure_requests where id=(select uuid from closure_test_request)),
 interval '30 days','the notice period is exactly 30 calendar days');
select extensions.ok(
 (select policy_acknowledged_at is not null from public.account_closure_requests
  where id=(select uuid from closure_test_request)),
 'the request stores the second policy acknowledgement');
select extensions.ok(
 exists(select 1 from public.user_notifications
  where recipient_account_id='53000000-0000-4000-8000-000000000003'
   and notification_type='account.closure_requested'),
 'the account holder receives an immediate in-app notice');
select extensions.is(
 (select count(distinct recipient_account_id) from public.user_notifications
  where resource_id=(select uuid from closure_test_request)
   and notification_type='account.closure_requested'),
 3::bigint,'all active organization managers and the account holder are notified');

set local role authenticated;
select set_config('request.jwt.claim.sub','53000000-0000-4000-8000-000000000003',true);
select extensions.lives_ok(
 'select public.cancel_account_closure_request()',
 'the account holder can cancel the request during the notice period');
reset role;

select extensions.is(
 (select status from public.account_closure_requests where id=(select uuid from closure_test_request)),
 'cancelled','the request history records cancellation');
select extensions.is(
 (select status::text from public.user_accounts where id='53000000-0000-4000-8000-000000000003'),
 'active','cancellation leaves the personal account active');
select extensions.ok(
 exists(select 1 from public.user_notifications
  where recipient_account_id='53000000-0000-4000-8000-000000000003'
   and notification_type='account.closure_cancelled')
 and exists(select 1 from public.user_notifications
  where recipient_account_id='53000000-0000-4000-8000-000000000001'
   and notification_type='account.closure_cancelled'),
 'the cancellation is notified to the account holder and organization managers');
select extensions.ok(
 exists(select 1 from public.audit_events
  where actor_user_id='53000000-0000-4000-8000-000000000003'
   and action='account.closure_requested')
 and exists(select 1 from public.audit_events
  where actor_user_id='53000000-0000-4000-8000-000000000003'
   and action='account.closure_cancelled'),
 'request and cancellation are preserved in the append-only audit trail');

select * from extensions.finish();
rollback;
