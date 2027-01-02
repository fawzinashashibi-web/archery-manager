begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

select extensions.ok(
  pg_catalog.to_regprocedure('public.update_organization_local_member_record(uuid,uuid,text,text,text,text)') is not null,
  'the local member record update RPC exists'
);
select extensions.ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.update_organization_local_member_record(uuid,uuid,text,text,text,text)',
    'EXECUTE'
  ),
  'authenticated users can invoke the guarded update RPC'
);
select extensions.ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.update_organization_local_member_record(uuid,uuid,text,text,text,text)',
    'EXECUTE'
  ),
  'anonymous visitors cannot update local member records'
);
select extensions.ok(
  not pg_catalog.has_table_privilege(
    'authenticated',
    'public.organization_member_records',
    'UPDATE'
  ),
  'authenticated users cannot update local member tables directly'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class
   where oid='public.organization_member_records'::regclass),
  'local member records continue to enforce row-level security'
);

select * from extensions.finish();
rollback;
