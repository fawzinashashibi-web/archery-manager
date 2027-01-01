begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(6);
select extensions.ok(
  (select p.pronargdefaults=0 from pg_catalog.pg_proc p
   where p.oid='public.submit_organization_membership_application(uuid,uuid)'::regprocedure),
  'the offer-aware RPC requires callers to pass its second argument explicitly'
);
select extensions.ok(
  pg_catalog.to_regprocedure('public.submit_organization_membership_application(uuid)') is not null
  and (select p.pronargdefaults=0 from pg_catalog.pg_proc p
       where p.oid='public.submit_organization_membership_application(uuid)'::regprocedure),
  'the one-argument compatibility wrapper remains separately callable'
);
select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.submit_organization_membership_application(uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.submit_organization_membership_application(uuid,uuid)','EXECUTE'),
  'legacy and offer-aware application submission remain available to authenticated accounts'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_membership_application_queue(uuid)'::regprocedure)
    like '%has_secretary_membership_admin_authority%'
  and pg_catalog.pg_get_functiondef('public.get_organization_membership_application_queue(uuid)'::regprocedure)
    like '%selected_offer_label%',
  'the queue supports delegated Secretary authority and returns the immutable offer snapshot'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.get_organization_membership_application_queue(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.submit_organization_membership_application(uuid)','EXECUTE'),
  'anonymous users cannot access private application administration or submission RPCs'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_membership_application_queue(uuid)'::regprocedure)
    like '%affiliated_organization%'
    and pg_catalog.pg_get_functiondef('public.get_organization_membership_application_queue(uuid)'::regprocedure)
    like '%contact_email%',
  'the pending queue returns applicant email only with explicit Organization contact consent'
);
select * from extensions.finish();
rollback;
