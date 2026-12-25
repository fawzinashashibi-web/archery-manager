-- pgTAP security contract for the V2 audit event store.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(9);

select extensions.ok(
  (select c.relrowsecurity
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'audit_events'),
  'RLS is enabled on audit_events'
);

select extensions.ok(
  (select c.relforcerowsecurity
   from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'audit_events'),
  'RLS is forced on audit_events'
);

select extensions.is_empty(
  $$select policyname
    from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'audit_events'$$,
  'no client-facing audit policies exist'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.audit_events', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.audit_events', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.audit_events', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.audit_events', 'DELETE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.audit_events', 'TRUNCATE'),
  'authenticated has no direct audit table privileges'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('service_role', 'public.audit_events', 'SELECT')
  and not pg_catalog.has_table_privilege('service_role', 'public.audit_events', 'INSERT')
  and not pg_catalog.has_table_privilege('service_role', 'public.audit_events', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.audit_events', 'DELETE')
  and not pg_catalog.has_table_privilege('service_role', 'public.audit_events', 'TRUNCATE'),
  'service_role cannot bypass the audited write function with direct table privileges'
);

select extensions.ok(
  pg_catalog.has_schema_privilege('service_role', 'app_private', 'USAGE'),
  'service_role can resolve the restricted audit writer function'
);

select extensions.ok(
  pg_catalog.has_function_privilege(
    'service_role',
    'app_private.write_audit_event(uuid,text,text,uuid,text,jsonb,uuid)',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.write_audit_event(uuid,text,text,uuid,text,jsonb,uuid)',
    'EXECUTE'
  ),
  'only the trusted server role can execute the audit writer'
);

select extensions.is(
  (select count(*)::integer
   from pg_catalog.pg_trigger t
   join pg_catalog.pg_class c on c.oid = t.tgrelid
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'audit_events'
     and not t.tgisinternal),
  2,
  'row mutation and truncate protection triggers are installed'
);

select extensions.ok(
  not pg_catalog.has_sequence_privilege('service_role', 'public.audit_events_id_seq', 'USAGE')
  and not pg_catalog.has_sequence_privilege('authenticated', 'public.audit_events_id_seq', 'USAGE'),
  'sequence access is not exposed directly to application roles'
);

select * from extensions.finish();
rollback;
