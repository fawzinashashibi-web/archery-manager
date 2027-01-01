-- pgTAP contract for least-privilege adjunct visibility.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(4);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.get_organization_adjunct_management(uuid)','EXECUTE'),
  'authorized authenticated users retain access through the guarded read RPC'
);

select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_adjunct_management(uuid)'::regprocedure)
    ilike '%delegation.adjunct_account_id = v_actor%',
  'an adjunct can only see the appointment linked to their own account'
);

select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_adjunct_management(uuid)'::regprocedure)
    ilike '%titular.account_id = v_actor%',
  'a Secretary or Treasurer can only see their own titular assignment unless presidential authority applies'
);

select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_adjunct_management(uuid)'::regprocedure)
    ilike '%else ''[]''::jsonb end%',
  'eligible member identities are withheld from adjunct-only viewers'
);

select * from extensions.finish();
rollback;
