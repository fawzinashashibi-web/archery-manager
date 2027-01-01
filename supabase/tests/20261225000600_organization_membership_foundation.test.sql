-- pgTAP security and integrity contract for organization memberships.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(12);

select extensions.ok(
  (select c.relrowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_memberships'),
  'RLS is enabled on organization_memberships'
);

select extensions.ok(
  (select c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_memberships'),
  'RLS is forced on organization_memberships'
);

select extensions.ok(
  (select c.relrowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_membership_events'),
  'RLS is enabled on organization_membership_events'
);

select extensions.ok(
  (select c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_membership_events'),
  'RLS is forced on organization_membership_events'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organization_memberships', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_memberships', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_memberships', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_memberships', 'DELETE')
  and not pg_catalog.has_table_privilege('anon', 'public.organization_memberships', 'SELECT'),
  'browser roles have no direct membership table access'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organization_membership_events', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_membership_events', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_membership_events', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_membership_events', 'DELETE')
  and not pg_catalog.has_table_privilege('anon', 'public.organization_membership_events', 'SELECT'),
  'browser roles have no direct membership history access'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organization_memberships', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_memberships', 'INSERT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_memberships', 'UPDATE'),
  'trusted server role can maintain membership records'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organization_membership_events', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_membership_events', 'INSERT')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_membership_events', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_membership_events', 'DELETE'),
  'trusted server role can append but cannot directly rewrite membership history'
);

select extensions.ok(
  exists (
    select 1
    from pg_catalog.pg_index i
    join pg_catalog.pg_class c on c.oid = i.indexrelid
    where c.relname = 'organization_memberships_one_active_idx'
      and i.indisunique
      and i.indpred is not null
  ),
  'only one active membership period per account and organization is enforced'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_membership_events'
      and t.tgname = 'organization_membership_events_reject_row_mutation'
      and not t.tgisinternal
  ),
  'membership history rejects row updates and deletes'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_membership_events'
      and t.tgname = 'organization_membership_events_reject_truncate'
      and not t.tgisinternal
  ),
  'membership history rejects truncation'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.prevent_organization_membership_event_mutation()',
    'EXECUTE'
  ),
  'authenticated users cannot invoke the history protection function'
);

select * from extensions.finish();
rollback;
