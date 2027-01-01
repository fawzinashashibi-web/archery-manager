begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(6);

select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_membership_application_queue(uuid)'::regprocedure)
    like '%has_secretary_membership_admin_authority%',
  'the application queue requires active Secretary authority and current space access'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.record_organization_application_decision(uuid,text,date,text,text)'::regprocedure)
    like '%has_secretary_membership_admin_authority%',
  'recording a collegial decision requires active Secretary authority'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.record_organization_membership(uuid,uuid,date,uuid)'::regprocedure)
    like '%has_secretary_membership_admin_authority%',
  'admission requires active Secretary authority'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)'::regprocedure)
    like '%has_secretary_membership_admin_authority%',
  'the atomic admission workflow checks active Secretary authority'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.can_manage_organization_membership_applications(uuid)'::regprocedure)
    like '%has_secretary_membership_admin_authority%',
  'the UI capability check uses the same effective authority'
);
select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.get_organization_membership_application_queue(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.get_organization_membership_application_queue(uuid)','EXECUTE')
  and not exists (
    select 1 from pg_catalog.pg_proc p,
      lateral pg_catalog.aclexplode(p.proacl) acl
    where p.oid='public.get_organization_membership_application_queue(uuid)'::regprocedure
      and acl.grantee=0 and acl.privilege_type='EXECUTE'
  ),
  'the application queue is callable only by authenticated users'
);

select * from extensions.finish();
rollback;
