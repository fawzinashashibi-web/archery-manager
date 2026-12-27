-- pgTAP contract for read-only Secretary access to application responsibilities.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(4);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('53920000-0000-4000-8000-000000000001','authenticated','authenticated','president-042@example.test','x',now(),'{}','{}',now(),now()),
 ('53920000-0000-4000-8000-000000000002','authenticated','authenticated','secretary-042@example.test','x',now(),'{}','{}',now(),now()),
 ('53920000-0000-4000-8000-000000000003','authenticated','authenticated','treasurer-042@example.test','x',now(),'{}','{}',now(),now()),
 ('53920000-0000-4000-8000-000000000004','authenticated','authenticated','member-042@example.test','x',now(),'{}','{}',now(),now());

create temporary table secretary_read_org(id uuid);
create temporary table secretary_read_secretary(id uuid);
create temporary table secretary_read_treasurer(id uuid);
grant select,insert on secretary_read_org,secretary_read_secretary,secretary_read_treasurer to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','53920000-0000-4000-8000-000000000001',true);
insert into secretary_read_org select public.create_organization('Secretary responsibility read test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53920000-0000-4000-8000-000000000002','active',current_date,'53920000-0000-4000-8000-000000000001' from secretary_read_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53920000-0000-4000-8000-000000000003','active',current_date,'53920000-0000-4000-8000-000000000001' from secretary_read_org;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'53920000-0000-4000-8000-000000000004','active',current_date,'53920000-0000-4000-8000-000000000001' from secretary_read_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','53920000-0000-4000-8000-000000000001',true);
insert into secretary_read_secretary
select public.assign_organization_application_responsibility(
 (select id from secretary_read_org),'53920000-0000-4000-8000-000000000002','secretary');
insert into secretary_read_treasurer
select public.assign_organization_application_responsibility(
 (select id from secretary_read_org),'53920000-0000-4000-8000-000000000003','treasurer');
reset role;
update public.organizations set verification_status='verified' where id=(select id from secretary_read_org);

set local role authenticated;
select set_config('request.jwt.claim.sub','53920000-0000-4000-8000-000000000002',true);
select extensions.is(
 pg_catalog.jsonb_array_length(public.get_organization_responsibility_management((select id from secretary_read_org))->'assignments'),
 3,'the Secretary can consult the application responsibility register'
);
select extensions.is(
 public.can_manage_organization_responsibilities((select id from secretary_read_org)),
 false,'the Secretary cannot manage application responsibilities'
);
select extensions.throws_ok(
 pg_catalog.format('select public.assign_organization_application_responsibility(%L,%L,%L)',
  (select id from secretary_read_org),'53920000-0000-4000-8000-000000000004','it_manager'),
 '42501',null,'the Secretary cannot nominate an application manager'
);
select extensions.throws_ok(
 pg_catalog.format('select public.end_organization_application_responsibility(%L,%L,%L)',
  (select id from secretary_read_org),(select id from secretary_read_treasurer),'Retrait interdit'),
 '42501',null,'the Secretary cannot revoke an application responsibility'
);
reset role;

select * from extensions.finish();
rollback;
