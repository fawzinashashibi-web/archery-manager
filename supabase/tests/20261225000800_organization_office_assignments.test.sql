-- pgTAP contract for organization application-responsibility assignments.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(13);

select extensions.ok(
  (select c.relrowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_office_assignments'),
  'RLS is enabled on organization_office_assignments'
);

select extensions.ok(
  (select c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_office_assignments'),
  'RLS is forced on organization_office_assignments'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organization_office_assignments', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_office_assignments', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_office_assignments', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_office_assignments', 'DELETE')
  and not pg_catalog.has_table_privilege('anon', 'public.organization_office_assignments', 'SELECT'),
  'browser roles cannot access application-responsibility assignments'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organization_office_assignments', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_office_assignments', 'INSERT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_office_assignments', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_office_assignments', 'DELETE'),
  'trusted server can manage assignments but cannot delete them'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_office_assignments_one_active_office_idx'
  ),
  'only one active holder can exist for each application responsibility in an organization'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'organization_office_assignments_office_check'
  )
  and exists (
    select 1 from pg_catalog.pg_constraint
    where conname = 'organization_office_assignments_lifecycle_check'
  ),
  'office codes and assignment lifecycle are constrained'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_office_assignments'
      and t.tgname = 'organization_office_assignments_validate'
      and not t.tgisinternal
  ),
  'assignment creation requires active membership and enforces incompatible office combinations'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_office_assignments'
      and t.tgname = 'organization_office_assignments_reject_delete'
      and not t.tgisinternal
  ),
  'office assignment rows cannot be deleted'
);

select extensions.ok(
  (select c.relrowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_office_assignment_events')
  and
  (select c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_office_assignment_events'),
  'RLS is enabled and forced on office assignment events'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organization_office_assignment_events', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_office_assignment_events', 'INSERT')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_office_assignment_events', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_office_assignment_events', 'DELETE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_office_assignment_events', 'SELECT'),
  'office history is append-only and unavailable to browser roles'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_office_assignment_events'
      and t.tgname = 'organization_office_assignment_events_reject_row_mutation'
      and not t.tgisinternal
  )
  and exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_office_assignment_events'
      and t.tgname = 'organization_office_assignment_events_reject_truncate'
      and not t.tgisinternal
  ),
  'office assignment history rejects update, delete and truncate'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.validate_organization_office_assignment()',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.record_organization_office_assignment_event()',
    'EXECUTE'
  ),
  'browser users cannot invoke internal assignment functions'
);

select extensions.ok(
   pg_catalog.obj_description('public.organization_office_assignments'::regclass, 'pg_class')
     like '%application-responsibility%'
   and pg_catalog.col_description(
     'public.organization_office_assignments'::regclass, 4
   ) like '%Application responsibility code%'
   and pg_catalog.obj_description('public.organization_adjunct_delegations'::regclass, 'pg_class')
     like '%Application-rights delegation%'
   and pg_catalog.obj_description('public.organization_board_change_cycles'::regclass, 'pg_class')
     like '%statutory board composition%',
   'application responsibilities, adjunct delegations and statutory board snapshots are explicitly documented as separate concepts'
 );

select * from extensions.finish();
rollback;
