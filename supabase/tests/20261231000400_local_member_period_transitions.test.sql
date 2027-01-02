begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);

select extensions.ok(
  pg_catalog.to_regprocedure('public.list_organization_local_member_record_history(uuid)') is not null,
  'the former local member history RPC exists'
);
select extensions.ok(
  pg_catalog.to_regprocedure('public.transition_organization_local_member_period(uuid,uuid,text,date)') is not null,
  'the local membership period transition RPC exists'
);
select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.list_organization_local_member_record_history(uuid)','EXECUTE'),
  'authenticated users can invoke the guarded former member history RPC'
);
select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.transition_organization_local_member_period(uuid,uuid,text,date)','EXECUTE'),
  'authenticated users can invoke the guarded period transition RPC'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.list_organization_local_member_record_history(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.transition_organization_local_member_period(uuid,uuid,text,date)','EXECUTE'),
  'anonymous visitors cannot inspect or change local membership periods'
);
select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated','public.organization_member_periods','UPDATE'),
  'authenticated users cannot directly update membership periods'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class
   where oid='public.organization_member_periods'::regclass),
  'local membership periods enforce row-level security'
);

select extensions.ok(
  pg_catalog.to_regprocedure('public.list_organization_local_member_period_history(uuid)') is not null
  and pg_catalog.has_function_privilege('authenticated','public.list_organization_local_member_period_history(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.list_organization_local_member_period_history(uuid)','EXECUTE'),
  'the full local period history is available only through the guarded authenticated RPC'
);
select * from extensions.finish();
rollback;
