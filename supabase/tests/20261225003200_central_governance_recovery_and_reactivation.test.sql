-- pgTAP contract for independent confirmations, central appointment and personal reactivation.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(26);

select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_organization_governance_recovery_case(uuid)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.submit_organization_governance_recovery_confirmation(uuid,text,text,boolean)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.get_platform_governance_recovery_cases()','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.resolve_organization_governance_recovery_case(uuid,uuid,text,text,text,uuid,text,boolean)','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.can_reactivate_my_account()','EXECUTE')
 and pg_catalog.has_function_privilege('authenticated','public.request_account_reactivation()','EXECUTE'),
 'the scoped recovery and reactivation RPCs are granted to authenticated users'
);
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.submit_organization_governance_recovery_confirmation(uuid,text,text,boolean)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.resolve_organization_governance_recovery_case(uuid,uuid,text,text,text,uuid,text,boolean)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.request_account_reactivation()','EXECUTE'),
 'anonymous users cannot submit confirmations, resolve cases or reactivate accounts'
);
select extensions.ok(
 not pg_catalog.has_table_privilege('authenticated','public.platform_administrators','SELECT'),
 'ordinary users cannot read or appoint platform administrators'
);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,last_sign_in_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('53200000-0000-4000-8000-000000000001','authenticated','authenticated','recovery-president@example.test','x',now(),now(),'{}','{}',now(),now()),
 ('53200000-0000-4000-8000-000000000002','authenticated','authenticated','recovery-secretary@example.test','x',now(),now(),'{}','{}',now(),now()),
 ('53200000-0000-4000-8000-000000000003','authenticated','authenticated','recovery-successor@example.test','x',now(),now(),'{}','{}',now(),now()),
 ('53200000-0000-4000-8000-000000000004','authenticated','authenticated','recovery-confirmer@example.test','x',now(),now(),'{}','{}',now(),now()),
 ('53200000-0000-4000-8000-000000000005','authenticated','authenticated','recovery-platform-admin@example.test','x',now(),now(),'{}','{}',now(),now());

create temporary table recovery_test_org(id uuid);
create temporary table recovery_test_request(id uuid);
create temporary table recovery_test_case(id uuid);
grant select,insert on recovery_test_org,recovery_test_request,recovery_test_case to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000001',true);
insert into recovery_test_org select public.create_organization('Central recovery test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53200000-0000-4000-8000-000000000002','active',current_date,'53200000-0000-4000-8000-000000000001' from recovery_test_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53200000-0000-4000-8000-000000000003','active',current_date,'53200000-0000-4000-8000-000000000001' from recovery_test_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53200000-0000-4000-8000-000000000004','active',current_date,'53200000-0000-4000-8000-000000000001' from recovery_test_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000001',true);
select public.assign_organization_application_responsibility(
 (select id from recovery_test_org),'53200000-0000-4000-8000-000000000002','secretary');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000001',true);
select public.assign_organization_application_responsibility(
 (select id from recovery_test_org),'53200000-0000-4000-8000-000000000004','vice_president');
reset role;

update public.organizations set verification_status='verified'
where id=(select id from recovery_test_org);
set constraints all immediate;
set constraints all deferred;

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000002',true);
insert into recovery_test_request select public.request_account_closure(true);
reset role;

with anchor as (select pg_catalog.clock_timestamp()-interval '31 days' as requested_at)
update public.account_closure_requests r
set requested_at=anchor.requested_at,
    due_at=anchor.requested_at+interval '30 days',
    last_reminder_at=anchor.requested_at
from anchor
where r.id=(select id from recovery_test_request);

select app_private.process_account_closure_requests();
set constraints all immediate;
insert into recovery_test_case
select id from public.organization_governance_recovery_cases
where organization_id=(select id from recovery_test_org)
  and affected_account_id='53200000-0000-4000-8000-000000000002'
  and status='open';

-- The deadline processor's suspended-account check has been flushed above.
-- Restore deferred checks so central successor replacement is atomic.
set constraints all deferred;

select extensions.is(
 (select status::text from public.user_accounts where id='53200000-0000-4000-8000-000000000002'),
 'suspended','the former secretary remains suspended after the governance hold');

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000002',true);
select extensions.is(
 (select count(*) from public.get_my_governance_recovery_holds()),
 1::bigint,'the suspended account holder can see their own affected organization and recovery case');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000002',true);
select extensions.is(
 public.can_reactivate_my_account(),
 false,'the former account holder cannot reactivate while the governance recovery case remains open');
reset role;

insert into public.platform_administrators(account_id,status)
values ('53200000-0000-4000-8000-000000000005','active');

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000003',true);
select public.submit_organization_governance_recovery_confirmation(
 (select id from recovery_test_case),'Membre du bureau','Procès-verbal du 20 décembre 2026',true);
select extensions.is(
 (select confirmations_count from public.get_organization_governance_recovery_case((select id from recovery_test_org))),
 1::bigint,'the first independent confirmation is recorded');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000004',true);
select public.submit_organization_governance_recovery_confirmation(
 (select id from recovery_test_case),'Secrétaire adjoint','Procès-verbal du 20 décembre 2026',true);
select extensions.is(
 (select confirmations_count from public.get_organization_governance_recovery_case((select id from recovery_test_org))),
 2::bigint,'the second distinct confirmation completes the independent double confirmation');
reset role;

select extensions.ok(
 exists(select 1 from public.user_notifications
  where recipient_account_id='53200000-0000-4000-8000-000000000005'
   and notification_type='organization.governance_recovery_ready_for_review'),
 'the central authority is notified when the second independent confirmation arrives');

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000005',true);
select extensions.is(
 (select pg_catalog.jsonb_array_length(confirmations)
  from public.get_platform_governance_recovery_cases()),
 2,'the central authority can inspect both confirmations and their supporting references');
select extensions.lives_ok(
 $$select public.resolve_organization_governance_recovery_case(
   (select id from recovery_test_case),
   '53200000-0000-4000-8000-000000000003',
   'secretary',
   'Secrétaire désigné par le bureau confirmé',
   'Dossier central REC-2026-001',
   null,
   null,
   true
 )$$,
 'the central authority can resolve the case after verifying the supporting documents');
reset role;
set constraints all immediate;

select extensions.is(
 (select status from public.organization_governance_recovery_cases where id=(select id from recovery_test_case)),
 'resolved','the central recovery case is marked resolved');
select extensions.is(
 (select successor_statutory_capacity from public.organization_governance_recovery_cases where id=(select id from recovery_test_case)),
 'Secrétaire désigné par le bureau confirmé','the central authority records the successor statutory capacity');
select extensions.is(
 (select resolution_reference from public.organization_governance_recovery_cases where id=(select id from recovery_test_case)),
 'Dossier central REC-2026-001','the central authority records the verified resolution reference');
select extensions.is(
 (select status from public.organization_office_assignments
  where organization_id=(select id from recovery_test_org)
   and account_id='53200000-0000-4000-8000-000000000003'
   and office_code='secretary'),
 'active','the selected successor receives the new application responsibility');
select extensions.is(
 (select status from public.organization_office_assignments
  where organization_id=(select id from recovery_test_org)
   and account_id='53200000-0000-4000-8000-000000000002'
   and office_code='secretary'),
 'ended','the former suspended account responsibility is closed');
select extensions.is(
 (select status::text from public.user_accounts where id='53200000-0000-4000-8000-000000000002'),
 'suspended','central recovery does not reactivate the former account holder');
select extensions.ok(
 app_private.organization_has_two_active_managers((select id from recovery_test_org)),
 'the successor appointment restores two distinct active managers');

update auth.users
set last_sign_in_at=pg_catalog.clock_timestamp()-interval '1 hour'
where id='53200000-0000-4000-8000-000000000002';

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000002',true);
select extensions.is(
 public.can_reactivate_my_account(),
 false,'a stale sign-in does not satisfy identity verification');
reset role;

update auth.users
set last_sign_in_at=pg_catalog.clock_timestamp()
where id='53200000-0000-4000-8000-000000000002';

set local role authenticated;
select set_config('request.jwt.claim.sub','53200000-0000-4000-8000-000000000002',true);
select extensions.is(
 public.can_reactivate_my_account(),
 true,'reactivation becomes available after governance recovery and a recent verified sign-in');
select extensions.lives_ok(
 'select public.request_account_reactivation()',
 'the account holder can personally request reactivation after identity verification');
reset role;
set constraints all immediate;

select extensions.is(
 (select status::text from public.user_accounts where id='53200000-0000-4000-8000-000000000002'),
 'active','the account holder is reactivated without any action by the new manager');
select extensions.is(
 (select status from public.account_closure_requests where id=(select id from recovery_test_request)),
 'reactivated','the historical closure request records its later reactivation');
select extensions.ok(
 exists(select 1 from public.account_reactivation_events
  where account_id='53200000-0000-4000-8000-000000000002'
   and identity_verification_method='recent_verified_email_sign_in'),
 'the identity verification and reactivation are recorded');
select extensions.ok(
 exists(select 1 from public.user_notifications
  where recipient_account_id='53200000-0000-4000-8000-000000000002'
   and notification_type='organization.governance_recovery_resolved')
 and exists(select 1 from public.user_notifications
  where recipient_account_id='53200000-0000-4000-8000-000000000002'
   and notification_type='account.reactivated'),
 'the former holder is notified when governance is restored and the account is reactivated');
select extensions.ok(
 exists(select 1 from public.audit_events
  where actor_user_id='53200000-0000-4000-8000-000000000005'
   and action='organization.governance_recovery_resolved')
 and exists(select 1 from public.audit_events
  where actor_user_id='53200000-0000-4000-8000-000000000002'
   and action='account.reactivated'),
 'central resolution and personal reactivation are both audited');

select * from extensions.finish();
rollback;
