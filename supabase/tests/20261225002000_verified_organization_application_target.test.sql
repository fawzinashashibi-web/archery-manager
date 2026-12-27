begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(7);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_verified_organization_membership_application_target(uuid)','EXECUTE')
 and pg_catalog.has_function_privilege('anon','public.get_verified_organization_membership_application_target(uuid)','EXECUTE'),
 'public shared-link lookup is available to visitors and authenticated accounts');
select extensions.ok(
 not pg_catalog.has_table_privilege('anon','public.organizations','SELECT'),
 'anonymous visitors cannot enumerate organization records directly');
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('52000000-0000-4000-8000-000000000010','authenticated','authenticated','target-owner@example.test','x',now(),'{}','{}',now(),now()),
 ('52000000-0000-4000-8000-000000000011','authenticated','authenticated','target-treasurer@example.test','x',now(),'{}','{}',now(),now()),
 ('52000000-0000-4000-8000-000000000012','authenticated','authenticated','target-vp@example.test','x',now(),'{}','{}',now(),now()),
 ('52000000-0000-4000-8000-000000000013','authenticated','authenticated','target-new-vp@example.test','x',now(),'{}','{}',now(),now());
create temporary table target_org(id uuid);
create temporary table draft_org(id uuid);
grant select,insert on target_org,draft_org to authenticated;
grant select on target_org,draft_org to anon;
set local role authenticated;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000010',true);
insert into target_org select public.create_organization('Verified application target');
insert into draft_org select public.create_organization('Unverified application target');
reset role;
insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,member.account_id,'active',current_date,'52000000-0000-4000-8000-000000000010'
from target_org cross join (values
 ('52000000-0000-4000-8000-000000000011'::uuid),
 ('52000000-0000-4000-8000-000000000012'::uuid),
 ('52000000-0000-4000-8000-000000000013'::uuid)
) as member(account_id);
insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'52000000-0000-4000-8000-000000000011','treasurer',current_date,'52000000-0000-4000-8000-000000000010' from target_org;

set constraints all immediate;
select extensions.throws_ok(
 pg_catalog.format('update public.organizations set verification_status=''verified'' where id=%L',(select id from target_org)),
 '23514',null,'an organization cannot become verified before an active Vice-President is appointed');
set constraints all deferred;

insert into public.organization_office_assignments(organization_id,account_id,office_code,assigned_on,assigned_by_account_id)
select id,'52000000-0000-4000-8000-000000000012','vice_president',current_date,'52000000-0000-4000-8000-000000000010' from target_org;
update public.organizations set verification_status='verified' where id=(select id from target_org);
set constraints all immediate;
set constraints all deferred;
set local role anon;
select extensions.is(
 (select organization_name from public.get_verified_organization_membership_application_target((select id from target_org))),
 'Verified application target'::text,
 'anonymous visitor resolves only the exact verified organization shared with them');
select extensions.is(
 (select count(*) from public.get_verified_organization_membership_application_target((select id from draft_org))),
 0::bigint,
 'unverified organizations are not exposed as application targets');
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000010',true);
select public.assign_organization_application_responsibility(
 (select id from target_org),
 '52000000-0000-4000-8000-000000000013',
 'vice_president');
reset role;
set constraints all immediate;
select extensions.is(
 (select account_id from public.organization_office_assignments
  where organization_id=(select id from target_org)
    and office_code='vice_president' and status='active'),
 '52000000-0000-4000-8000-000000000013'::uuid,
 'the President can replace the Vice-President atomically without leaving a verified organization uncovered');
select extensions.throws_ok(
 pg_catalog.format(
  'update public.organization_office_assignments set status=''ended'',ended_on=current_date,ended_by_account_id=%L,end_reason=''No replacement'' where organization_id=%L and office_code=''vice_president'' and status=''active''',
  '52000000-0000-4000-8000-000000000010',
  (select id from target_org)
 ),
 '23514',null,'the active Vice-President cannot be removed from a verified organization before replacement');
select * from extensions.finish();
rollback;
