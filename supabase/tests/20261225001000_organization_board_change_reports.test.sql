-- pgTAP contract for independent organization board-change reports.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(16);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_board_change_cycles'),
  'board-change cycles have forced RLS'
);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_board_change_reports'),
  'board-change reports have forced RLS'
);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_board_change_events'),
  'board-change history has forced RLS'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_cycles', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_reports', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_events', 'SELECT')
  and not pg_catalog.has_table_privilege('anon', 'public.organization_board_change_reports', 'SELECT'),
  'browser roles cannot directly access board-change registers'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_cycles', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_cycles', 'INSERT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_cycles', 'UPDATE')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_reports', 'INSERT')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_reports', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_events', 'UPDATE'),
  'trusted server can run the workflow while reports and history remain immutable'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_cycles_one_open_idx')
  and exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_reports_one_role_per_cycle_idx')
  and exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_reports_one_reporter_per_cycle_idx'),
  'only one open cycle and one report per role and reporter are permitted'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_constraint
    where conname = 'organization_board_change_cycles_confirmation_check')
  and exists (select 1 from pg_catalog.pg_constraint
    where conname = 'organization_board_change_reports_composition_check')
  and exists (select 1 from pg_catalog.pg_constraint
    where conname = 'organization_board_change_reports_role_check'),
  'cycle confirmation and report payloads have explicit constraints'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_validate'
      and not t.tgisinternal),
  'only the active President can open a board-change cycle'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_validate'
      and not t.tgisinternal),
  'the second report is validated against the required independent officeholder'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_record_event'
      and not t.tgisinternal),
  'each report is historized and triggers comparison of the two submissions'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_validate_update'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_reject_delete'
      and not t.tgisinternal),
  'cycle identity is immutable and status can transition only once'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_reject_mutation'
      and not t.tgisinternal),
  'independent reports cannot be updated or deleted'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_events'
      and t.tgname = 'organization_board_change_events_reject_row_mutation'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_events'
      and t.tgname = 'organization_board_change_events_reject_truncate'
      and not t.tgisinternal),
  'board-change history is append-only'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_record_event'
      and not t.tgisinternal),
  'opening a cycle creates an audit event'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_validate'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_record_event'
      and not t.tgisinternal),
  'both declaration acceptance and pair reconciliation are enforced by database triggers'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.validate_organization_board_change_cycle()',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.validate_organization_board_change_report()',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.record_organization_board_change_report_event()',
    'EXECUTE'
  ),
  'browser users cannot invoke internal board-change functions'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_events_cycle_idx')
  and exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_reports_reporter_history_idx'),
  'board-change reports and events are indexed for controlled history access'
);

select * from extensions.finish();
rollback;
