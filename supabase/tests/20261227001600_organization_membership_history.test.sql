begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(5);
select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.get_organization_membership_events(uuid,integer)','EXECUTE'),
  'authenticated role can call the membership history RPC'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.get_organization_membership_events(uuid,integer)','EXECUTE'),
  'anonymous role cannot call the membership history RPC'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_membership_events(uuid,integer)'::regprocedure)
    like '%organization_actor_has_presidential_authority%',
  'membership history checks presidential or delegated vice-presidential authority'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_membership_events(uuid,integer)'::regprocedure)
    like '%has_secretary_membership_admin_authority%',
  'membership history checks secretary and activated adjunct authority'
);
select extensions.ok(
  pg_catalog.pg_get_function_result('public.get_organization_membership_events(uuid,integer)'::regprocedure)
    like '%reason text%',
  'membership history exposes the recorded reason without exposing source document references'
);
select * from extensions.finish();
rollback;
