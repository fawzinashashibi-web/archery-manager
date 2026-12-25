begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(4);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_verified_organization_membership_application_target(uuid)','EXECUTE'),
 'authenticated accounts can resolve a shared organization application link');
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.get_verified_organization_membership_application_target(uuid)','EXECUTE'),
 'anonymous visitors cannot resolve organization application links');
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('52000000-0000-4000-8000-000000000010','authenticated','authenticated','target-owner@example.test','x',now(),'{}','{}',now(),now()),
 ('52000000-0000-4000-8000-000000000011','authenticated','authenticated','target-treasurer@example.test','x',now(),'{}','{}',now(),now());
create temporary table target_org(id uuid);
create temporary table draft_org(id uuid);
grant select,insert on target_org,draft_org to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000010',true);
insert into target_org select public.create_organization('Verified application target');
insert into draft_org select public.create_organization('Unverified application target');
reset role;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52000000-0000-4000-8000-000000000011','active',current_date,'52000000-0000-4000-8000-000000000010' from target_org;
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'52000000-0000-4000-8000-000000000011','treasurer',current_date,'52000000-0000-4000-8000-000000000010' from target_org;
update public.organizations set verification_status='verified' where id=(select id from target_org);
set local role authenticated;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000010',true);
select extensions.is(
 (select organization_name from public.get_verified_organization_membership_application_target((select id from target_org))),
 'Verified application target'::text,
 'the exact shared ID resolves only the verified organization display name');
select extensions.is(
 (select count(*) from public.get_verified_organization_membership_application_target((select id from draft_org))),
 0::bigint,
 'unverified organizations are not exposed as application targets');
reset role;
select * from extensions.finish();
rollback;
