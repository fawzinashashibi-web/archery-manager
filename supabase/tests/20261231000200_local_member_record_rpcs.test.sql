begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);

select extensions.ok(
  pg_catalog.to_regprocedure('public.list_organization_local_member_records(uuid)') is not null,
  'the local member record list RPC exists'
);
select extensions.ok(
  pg_catalog.to_regprocedure('public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text)') is not null,
  'the local member record creation RPC requires decision evidence'
);
select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.list_organization_local_member_records(uuid)','EXECUTE'),
  'authenticated users can invoke the guarded local member list RPC'
);
select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text)','EXECUTE'),
  'authenticated users can invoke the guarded local member creation RPC with decision evidence'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.list_organization_local_member_records(uuid)','EXECUTE'),
  'anonymous visitors cannot list local member records'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text)','EXECUTE'),
  'anonymous visitors cannot create local member records'
);
select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated','public.organization_member_records','SELECT'),
  'authenticated users cannot read local member tables directly'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class
   where oid='public.organization_member_records'::regclass),
  'local member records enforce row-level security'
);

select * from extensions.finish();
rollback;
