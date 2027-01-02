begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);

select extensions.ok(
  pg_catalog.to_regclass('public.organization_local_member_decisions') is not null,
  'local member admission decisions have a dedicated evidence register'
);
select extensions.ok(
  pg_catalog.to_regprocedure('public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text)') is not null,
  'local member creation requires a decision-aware RPC'
);
select extensions.ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text)',
    'EXECUTE'
  ),
  'authenticated membership administrators can invoke the guarded admission RPC'
);
select extensions.ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text)',
    'EXECUTE'
  ),
  'anonymous visitors cannot create local admissions'
);
select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'public.create_organization_local_member_record(uuid,text,text,text,text,date)',
    'EXECUTE'
  ),
  'the former admission RPC without decision evidence is no longer executable'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class
   where oid='public.organization_local_member_decisions'::regclass),
  'local member decision evidence enforces row-level security'
);
select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated','public.organization_local_member_decisions','SELECT')
  and not pg_catalog.has_table_privilege('authenticated','public.organization_local_member_decisions','INSERT'),
  'authenticated clients cannot access the decision evidence table directly'
);
select extensions.ok(
  pg_catalog.to_regprocedure('app_private.prevent_organization_local_member_decision_mutation()') is not null,
  'local member decision evidence has an append-only mutation guard'
);

select * from extensions.finish();
rollback;
