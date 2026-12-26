begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(6);

insert into auth.users (
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
 ('66000000-0000-4000-8000-000000000001','authenticated','authenticated','effective-president@example.test','x',now(),'{}','{}',now(),now()),
 ('66000000-0000-4000-8000-000000000002','authenticated','authenticated','future-treasurer@example.test','x',now(),'{}','{}',now(),now());

insert into public.organizations(id,display_name,created_by_account_id)
values('77000000-0000-4000-8000-000000000001','Effective board authority test','66000000-0000-4000-8000-000000000001');

insert into public.organization_memberships(organization_id,account_id,joined_on,created_by_account_id)
values
 ('77000000-0000-4000-8000-000000000001','66000000-0000-4000-8000-000000000001',current_date,'66000000-0000-4000-8000-000000000001'),
 ('77000000-0000-4000-8000-000000000001','66000000-0000-4000-8000-000000000002',current_date,'66000000-0000-4000-8000-000000000001');

insert into public.organization_office_assignments(
 organization_id,account_id,office_code,assigned_on,assigned_by_account_id
) values
 ('77000000-0000-4000-8000-000000000001','66000000-0000-4000-8000-000000000001','president',current_date,'66000000-0000-4000-8000-000000000001'),
 ('77000000-0000-4000-8000-000000000001','66000000-0000-4000-8000-000000000002','treasurer',current_date+1,'66000000-0000-4000-8000-000000000001');

select extensions.ok(
 app_private.has_effective_organization_board_change_reporter_authority(
  '77000000-0000-4000-8000-000000000001','66000000-0000-4000-8000-000000000001','president'
 ),
 'the currently appointed President has effective board-change authority'
);
select extensions.ok(
 not app_private.has_effective_organization_board_change_reporter_authority(
  '77000000-0000-4000-8000-000000000001','66000000-0000-4000-8000-000000000002','treasurer'
 ),
 'a future-dated Treasurer has no board-change authority before the effective date'
);

create temporary table effective_board_cycle(id uuid);
grant select,insert on effective_board_cycle to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 'insert into effective_board_cycle select public.open_organization_board_change_cycle(''77000000-0000-4000-8000-000000000001'')',
 'the effectively appointed President can open a board-change cycle'
);
select extensions.lives_ok(
 'select public.submit_organization_board_change_report((select id from effective_board_cycle),''president'',''66000000-0000-4000-8000-000000000002'',''{"schemaVersion":1,"offices":[{"id":"president","holderAccountId":"66000000-0000-4000-8000-000000000002"}]}'')',
 'the President can submit the first declaration'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','66000000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select public.get_organization_board_change_cycle('77000000-0000-4000-8000-000000000001')$$,
 '42501',null,
 'a future-dated Treasurer cannot inspect a pending board-change cycle'
);
select extensions.throws_ok(
 $$select public.submit_organization_board_change_report((select id from effective_board_cycle),'treasurer','66000000-0000-4000-8000-000000000002','{"schemaVersion":1,"offices":[{"id":"president","holderAccountId":"66000000-0000-4000-8000-000000000002"}]}')$$,
 '23514',null,
 'a future-dated Treasurer cannot submit a board-change declaration'
);
reset role;

select * from extensions.finish();
rollback;
