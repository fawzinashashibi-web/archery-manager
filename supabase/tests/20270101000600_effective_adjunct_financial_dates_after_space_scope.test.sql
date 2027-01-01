-- pgTAP regression guard: both adjunct paths require the delegation's effective date.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(1);
select extensions.is(
  (select (pg_catalog.length(definition)-pg_catalog.length(pg_catalog.replace(definition,'d.assigned_on <= current_date','')))
    / pg_catalog.length('d.assigned_on <= current_date')
   from (select pg_catalog.pg_get_functiondef('app_private.has_organization_financial_permission(uuid,text)'::regprocedure) as definition) source),
  2::integer,
  'Treasurer and Secretary Adjunct permissions both require an effective delegation date'
);
select * from extensions.finish();
rollback;
