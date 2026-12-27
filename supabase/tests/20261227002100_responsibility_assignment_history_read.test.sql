-- pgTAP contract for visible responsibility assignment history.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(2);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('52100000-0000-4000-8000-000000000001','authenticated','authenticated','president-021@example.test','x',now(),'{}','{}',now(),now()),
 ('52100000-0000-4000-8000-000000000002','authenticated','authenticated','secretary-021@example.test','x',now(),'{}','{}',now(),now());

create temporary table history_org(id uuid);
create temporary table old_assignment(id uuid);
grant select,insert on history_org,old_assignment to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000001',true);
insert into history_org select public.create_organization('Responsibility history test');
reset role;

insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
select id,'52100000-0000-4000-8000-000000000002','active',current_date,'52100000-0000-4000-8000-000000000001' from history_org;

set local role authenticated;
select set_config('request.jwt.claim.sub','52100000-0000-4000-8000-000000000001',true);
insert into old_assignment
select public.assign_organization_application_responsibility(
 (select id from history_org),'52100000-0000-4000-8000-000000000002','secretary');
select public.end_organization_application_responsibility(
 (select id from history_org),(select id from old_assignment),'Fin de mandat');
select extensions.ok(
 (select jsonb_array_length(public.get_organization_responsibility_management((select id from history_org))->'assignments') >= 2),
 'the authorized President receives current and ended assignments'
);
select extensions.ok(
 exists (
  select 1
  from pg_catalog.jsonb_array_elements(
   public.get_organization_responsibility_management((select id from history_org))->'assignments'
  ) assignment
  where assignment->>'assignment_id'=(select id::text from old_assignment)
    and assignment->>'status'='ended'
    and assignment->>'ended_on' is not null
    and assignment->>'end_reason'='Fin de mandat'
 ),
 'the ended assignment retains its date and reason in the history response'
);
reset role;
select * from extensions.finish();
rollback;
