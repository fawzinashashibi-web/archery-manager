-- pgTAP checks for independent board-change notifications.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_notify_second_reporter'
      and not t.tgisinternal
  ),
  'the first independent report triggers a notification to the required second reporter'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_notify_outcome'
      and not t.tgisinternal
  ),
  'the matched or divergent outcome triggers participant notifications'
);

select extensions.ok(
  not pg_catalog.has_function_privilege('anon', 'app_private.resolve_board_change_second_reporter(uuid)', 'EXECUTE')
  and not pg_catalog.has_function_privilege('authenticated', 'app_private.resolve_board_change_second_reporter(uuid)', 'EXECUTE'),
  'the reporter resolver is not directly executable by browser roles'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private'
      and p.proname = 'notify_board_change_second_reporter'
      and p.prosecdef
  )
  and exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private'
      and p.proname = 'notify_board_change_cycle_outcome'
      and p.prosecdef
  ),
  'notification triggers write through controlled security-definer functions'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'user_notifications'
      and c.relrowsecurity and c.relforcerowsecurity
  ),
  'notifications remain protected by forced row-level security'
);

select * from extensions.finish();
rollback;
