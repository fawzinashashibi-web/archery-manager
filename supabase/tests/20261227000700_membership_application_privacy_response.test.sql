begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(2);

select extensions.ok(
  pg_catalog.pg_get_functiondef('public.record_organization_application_decision(uuid,text,date,text,text)'::regprocedure)
    like '%Application is not awaiting a decision%'
    and pg_catalog.pg_get_functiondef('public.record_organization_application_decision(uuid,text,date,text,text)'::regprocedure)
    like '%errcode = ''42501''%',
  'direct decision recording does not reveal whether an application identifier exists'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)'::regprocedure)
    like '%Application is not awaiting a decision%'
    and pg_catalog.pg_get_functiondef('public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)'::regprocedure)
    like '%errcode = ''42501''%',
  'the admission workflow does not reveal whether an application identifier exists'
);

select * from extensions.finish();
rollback;
