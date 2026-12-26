-- pgTAP regression: a future-dated Secretary must not block the effective Treasurer fallback.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

insert into auth.users (
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
 ('66000000-0000-4000-8000-000000000011','authenticated','authenticated','fallback-president@example.test','x',now(),'{}','{}',now(),now()),
 ('66000000-0000-4000-8000-000000000012','authenticated','authenticated','fallback-future-secretary@example.test','x',now(),'{}','{}',now(),now()),
 ('66000000-0000-4000-8000-000000000013','authenticated','authenticated','fallback-treasurer@example.test','x',now(),'{}','{}',now(),now());

insert into public.organizations(id,display_name,created_by_account_id)
values('77000000-0000-4000-8000-000000000011','Future Secretary fallback test','66000000-0000-4000-8000-000000000011');

insert into public.organization_memberships(organization_id,account_id,joined_on,created_by_account_id)
values
 ('77000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000011',current_date,'66000000-0000-4000-8000-000000000011'),
 ('77000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000012',current_date,'66000000-0000-4000-8000-000000000011'),
 ('77000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000013',current_date,'66000000-0000-4000-8000-000000000011');

insert into public.organization_office_assignments(
 organization_id,account_id,office_code,assigned_on,assigned_by_account_id
) values
 ('77000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000011','president',current_date,'66000000-0000-4000-8000-000000000011'),
 ('77000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000012','secretary',current_date+1,'66000000-0000-4000-8000-000000000011'),
 ('77000000-0000-4000-8000-000000000011','66000000-0000-4000-8000-000000000013','treasurer',current_date,'66000000-0000-4000-8000-000000000011');

create temporary table future_secretary_fallback_cycle(id uuid);
grant select,insert on future_secretary_fallback_cycle to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000011',true);
select extensions.lives_ok(
 'insert into future_secretary_fallback_cycle select public.open_organization_board_change_cycle(''77000000-0000-4000-8000-000000000011'')',
 'the current President can open the cycle while the Secretary appointment is future-dated'
);
select extensions.lives_ok(
 'select public.submit_organization_board_change_report((select id from future_secretary_fallback_cycle),''president'',''66000000-0000-4000-8000-000000000011'',''{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'')',
 'the President can submit the first declaration'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000013',true);
select extensions.ok(
 (public.get_organization_board_change_cycle('77000000-0000-4000-8000-000000000011')->>'required_reporter_role')='treasurer'
 and (public.get_organization_board_change_cycle('77000000-0000-4000-8000-000000000011')->>'can_submit')::boolean,
 'the effective Treasurer is selected as next reporter instead of the future Secretary'
);
select extensions.lives_ok(
 'select public.submit_organization_board_change_report((select id from future_secretary_fallback_cycle),''treasurer'',''66000000-0000-4000-8000-000000000011'',''{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'')',
 'the effective Treasurer can submit the second declaration'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000012',true);
select extensions.throws_ok(
 $$select public.get_organization_board_change_cycle('77000000-0000-4000-8000-000000000011')$$,
 '42501',null,
 'the future-dated Secretary cannot inspect or take over the pending cycle'
);
reset role;

select * from extensions.finish();
rollback;
