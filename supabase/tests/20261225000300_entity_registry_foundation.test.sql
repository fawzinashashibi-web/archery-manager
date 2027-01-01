-- pgTAP security contract for the V2 organization and federation registries.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(14);

select extensions.ok(
  (select c.relrowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organizations'),
  'RLS is enabled on organizations'
);

select extensions.ok(
  (select c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organizations'),
  'RLS is forced on organizations'
);

select extensions.ok(
  (select c.relrowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'federations'),
  'RLS is enabled on federations'
);

select extensions.ok(
  (select c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'federations'),
  'RLS is forced on federations'
);

select extensions.is_empty(
  $$select policyname from pg_catalog.pg_policies
    where schemaname = 'public' and tablename in ('organizations', 'federations')$$,
  'no direct client policies expose the registries'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organizations', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organizations', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organizations', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organizations', 'DELETE'),
  'authenticated has no direct privileges on organizations'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.federations', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.federations', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.federations', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.federations', 'DELETE'),
  'authenticated has no direct privileges on federations'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organizations', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.organizations', 'INSERT')
  and pg_catalog.has_table_privilege('service_role', 'public.organizations', 'UPDATE')
  and pg_catalog.has_table_privilege('service_role', 'public.organizations', 'DELETE'),
  'trusted server role has explicit organization access'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.federations', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.federations', 'INSERT')
  and pg_catalog.has_table_privilege('service_role', 'public.federations', 'UPDATE')
  and pg_catalog.has_table_privilege('service_role', 'public.federations', 'DELETE'),
  'trusted server role has explicit federation access'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated', 'app_private.create_organization(text,text)', 'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'anon', 'app_private.create_organization(text,text)', 'EXECUTE'
  ),
  'private organization implementation is not executable by API roles'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated', 'app_private.create_federation(text,text)', 'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'anon', 'app_private.create_federation(text,text)', 'EXECUTE'
  ),
  'private federation implementation is not executable by API roles'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated', 'app_private.write_audit_event(uuid,text,text,uuid,text,jsonb,uuid)', 'EXECUTE'
  ),
  'authenticated users cannot forge audit events directly'
);


select extensions.ok(
  (select p.prosecdef
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app_private' and p.proname = 'create_organization')
  and
  (select p.prosecdef
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app_private' and p.proname = 'create_federation'),
  'both entity creation RPCs execute with a restricted definer context'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'service_role', 'app_private.create_organization(text,text)', 'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'service_role', 'app_private.create_federation(text,text)', 'EXECUTE'
  ),
  'service_role cannot call end-user entity creation RPCs'
);

select * from extensions.finish();
rollback;
