begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(7);

insert into auth.users (
 id,aud,role,email,encrypted_password,email_confirmed_at,
 raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
 ('68000000-0000-4000-8000-000000000001','authenticated','authenticated','calendar-president@example.test','x',now(),'{}','{}',now(),now()),
 ('68000000-0000-4000-8000-000000000002','authenticated','authenticated','calendar-member@example.test','x',now(),'{}','{}',now(),now()),
 ('68000000-0000-4000-8000-000000000003','authenticated','authenticated','calendar-outsider@example.test','x',now(),'{}','{}',now(),now());

insert into public.organizations(id,display_name,verification_status,created_by_account_id)
values('78000000-0000-4000-8000-000000000001','Calendar test organization','verified','68000000-0000-4000-8000-000000000001');

insert into public.organization_memberships(organization_id,account_id,joined_on,created_by_account_id)
values
 ('78000000-0000-4000-8000-000000000001','68000000-0000-4000-8000-000000000001',current_date,'68000000-0000-4000-8000-000000000001'),
 ('78000000-0000-4000-8000-000000000001','68000000-0000-4000-8000-000000000002',current_date,'68000000-0000-4000-8000-000000000001');

insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
values
 ('78000000-0000-4000-8000-000000000001','68000000-0000-4000-8000-000000000001','president',current_date,'68000000-0000-4000-8000-000000000001'),
 ('78000000-0000-4000-8000-000000000001','68000000-0000-4000-8000-000000000002','vice_president',current_date,'68000000-0000-4000-8000-000000000001');

insert into public.organization_presidential_delegations(
 organization_id,vice_president_assignment_id,delegated_by_account_id,starts_at
)
select '78000000-0000-4000-8000-000000000001',a.id,'68000000-0000-4000-8000-000000000001',now()
from public.organization_office_assignments a
where a.organization_id='78000000-0000-4000-8000-000000000001' and a.office_code='vice_president';

set local role authenticated;
select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000001',true);
create temporary table calendar_created_activity(id uuid);
grant select,insert on calendar_created_activity to authenticated;
select extensions.lives_ok(
 $$insert into calendar_created_activity select public.create_organization_activity(
 '78000000-0000-4000-8000-000000000001','competition','Spring tournament','Club competition','Outdoor range',
 timestamp '2027-04-10 09:00',timestamp '2027-04-10 16:00')$$,
 'the President can create a shared Organization competition'
);
select extensions.is(
 (select count(*)::integer from public.get_organization_activities('78000000-0000-4000-8000-000000000001')),
 1,'the President can read the Organization calendar'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000002',true);
select extensions.is(
 (select count(*)::integer from public.get_organization_activities('78000000-0000-4000-8000-000000000001')),
 1,'an active member can read shared Organization activities'
);
select extensions.throws_ok(
 $$select public.create_organization_activity('78000000-0000-4000-8000-000000000001','event','Member event','','',timestamp '2027-04-11 09:00',timestamp '2027-04-11 10:00')$$,
 '42501',null,'an ordinary member cannot publish an Organization activity'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000003',true);
select extensions.throws_ok(
 $$select * from public.get_organization_activities('78000000-0000-4000-8000-000000000001')$$,
 '42501',null,'a non-member cannot read the Organization calendar'
);
select extensions.throws_ok(
 $$select count(*) from public.organization_activities$$,
 '42501',null,'authenticated users cannot read the activity table directly'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','68000000-0000-4000-8000-000000000002',true);
select extensions.is(
 (select status from public.get_organization_activities('78000000-0000-4000-8000-000000000001') limit 1),
 'scheduled','members see the scheduled status without access to personal Archer training data'
);
reset role;

select * from extensions.finish();
rollback;
