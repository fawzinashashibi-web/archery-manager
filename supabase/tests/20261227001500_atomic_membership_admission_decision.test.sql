begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(3);

select extensions.ok(
  not pg_catalog.has_function_privilege('authenticated',
    'public.record_organization_application_decision(uuid,text,date,text,text)','EXECUTE'),
  'authenticated users cannot record an approval without the atomic admission workflow'
);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated',
    'public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)','EXECUTE'),
  'authenticated users retain access to the atomic decision-and-admission workflow'
);

select extensions.ok(
  pg_catalog.pg_get_functiondef('public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)'::regprocedure)
    like '%record_organization_application_decision(%'
    and pg_catalog.pg_get_functiondef('public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)'::regprocedure)
    like '%record_organization_membership%',
  'the atomic workflow records the decision and creates membership in the same transaction'
);

select * from extensions.finish();
rollback;
