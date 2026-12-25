-- pgTAP contract for the collegial membership decision evidence register.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(9);

select extensions.ok(
  (select c.relrowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_membership_decisions'),
  'RLS is enabled on organization_membership_decisions'
);

select extensions.ok(
  (select c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_membership_decisions'),
  'RLS is forced on organization_membership_decisions'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organization_membership_decisions', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_membership_decisions', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_membership_decisions', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_membership_decisions', 'DELETE')
  and not pg_catalog.has_table_privilege('anon', 'public.organization_membership_decisions', 'SELECT'),
  'browser roles cannot read or alter collegial decision evidence'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organization_membership_decisions', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_membership_decisions', 'INSERT')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_membership_decisions', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_membership_decisions', 'DELETE'),
  'trusted server role can append and read decisions but cannot directly rewrite them'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_membership_decisions'
      and t.tgname = 'organization_membership_decisions_reject_row_mutation'
      and not t.tgisinternal
  ),
  'decision records reject row updates and deletes'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_membership_decisions'
      and t.tgname = 'organization_membership_decisions_reject_truncate'
      and not t.tgisinternal
  ),
  'decision records reject truncation'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.prevent_organization_membership_decision_mutation()',
    'EXECUTE'
  ),
  'authenticated users cannot invoke the decision protection function'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'organization_membership_decisions_kind_check'
  )
  and exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'organization_membership_decisions_outcome_check'
  ),
  'only initial admission and renewal decisions with explicit outcomes are represented'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'organization_membership_decisions_body_check'
  ),
  'each decision identifies its competent collegial body'
);

select * from extensions.finish();
rollback;
