-- pgTAP contract for the public entity-creation RPC entry points.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(9);

select extensions.ok(
  pg_catalog.has_function_privilege(
    'authenticated', 'public.create_organization(text,text)', 'EXECUTE'
  ),
  'authenticated users can invoke the organization creation RPC'
);

select extensions.ok(
  pg_catalog.has_function_privilege(
    'authenticated', 'public.create_federation(text,text)', 'EXECUTE'
  ),
  'authenticated users can invoke the federation creation RPC'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'anon', 'public.create_organization(text,text)', 'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'anon', 'public.create_federation(text,text)', 'EXECUTE'
  ),
  'anonymous users cannot invoke entity creation RPCs'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'service_role', 'public.create_organization(text,text)', 'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'service_role', 'public.create_federation(text,text)', 'EXECUTE'
  ),
  'service role cannot invoke end-user entity creation RPCs'
);

select extensions.ok(
  (select p.prosecdef
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_organization')
  and
  (select p.prosecdef
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_federation'),
  'public RPC wrappers execute as security definer'
);

select extensions.ok(
  not pg_catalog.has_schema_privilege('authenticated', 'app_private', 'USAGE'),
  'authenticated users cannot access the private implementation schema'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated', 'app_private.create_organization(text,text)', 'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated', 'app_private.create_federation(text,text)', 'EXECUTE'
  ),
  'authenticated users cannot invoke private implementation functions directly'
);

select extensions.ok(
  pg_catalog.has_function_privilege(
    'postgres', 'app_private.create_organization(text,text)', 'EXECUTE'
  )
  and pg_catalog.has_function_privilege(
    'postgres', 'app_private.create_federation(text,text)', 'EXECUTE'
  ),
  'database-owned wrappers can invoke the private implementations'
);

select extensions.ok(
  (select pg_catalog.array_position(p.proconfig, 'search_path=""') is not null
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_organization')
  and
  (select pg_catalog.array_position(p.proconfig, 'search_path=""') is not null
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'create_federation'),
  'public RPC wrappers use an empty search_path'
);

select * from extensions.finish();
rollback;
