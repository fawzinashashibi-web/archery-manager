begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(6);
select extensions.ok(pg_catalog.has_function_privilege('authenticated','public.get_organization_membership_application_history(uuid,integer)','EXECUTE'),'authenticated may call the history RPC');
select extensions.ok(not pg_catalog.has_function_privilege('anon','public.get_organization_membership_application_history(uuid,integer)','EXECUTE'),'anonymous may not call the history RPC');
select extensions.ok(pg_catalog.pg_get_functiondef('public.get_organization_membership_application_history(uuid,integer)'::regprocedure) like '%has_secretary_membership_admin_authority%','Secretary or activated adjunct authority is required');
select extensions.ok(pg_catalog.pg_get_functiondef('public.get_organization_membership_application_history(uuid,integer)'::regprocedure) like '%organization_actor_has_presidential_authority%','President or delegated Vice-President authority is supported');
select extensions.ok(pg_catalog.pg_get_function_result('public.get_organization_membership_application_history(uuid,integer)'::regprocedure) like '%selected_offer_label text%','the selected offer snapshot is part of the history');
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_membership_application_history(uuid,integer)'::regprocedure)
    like '%affiliated_organization%'
    and pg_catalog.pg_get_functiondef('public.get_organization_membership_application_history(uuid,integer)'::regprocedure)
    like '%contact_email%'
    and pg_catalog.pg_get_functiondef('public.get_organization_membership_application_history(uuid,integer)'::regprocedure)
    like '%null::text%',
  'application history requires applicant consent and never returns the recorder private email'
);
select * from extensions.finish();
rollback;
