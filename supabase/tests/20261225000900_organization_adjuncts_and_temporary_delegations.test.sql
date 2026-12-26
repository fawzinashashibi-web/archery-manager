-- pgTAP contract for adjuncts and explicit temporary delegations.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(16);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_adjunct_delegations'),
  'adjunct delegation register has forced RLS'
);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_adjunct_tasks'),
  'adjunct task register has forced RLS'
);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_adjunct_activations'),
  'adjunct activation register has forced RLS'
);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_presidential_delegations'),
  'presidential delegation register has forced RLS'
);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_temporary_activation_events'),
  'temporary activation history has forced RLS'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organization_adjunct_delegations', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_adjunct_tasks', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_adjunct_activations', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_presidential_delegations', 'INSERT')
  and not pg_catalog.has_table_privilege('anon', 'public.organization_temporary_activation_events', 'SELECT'),
  'browser roles cannot access delegation registers'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organization_adjunct_delegations', 'INSERT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_adjunct_delegations', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_adjunct_delegations', 'DELETE')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_presidential_delegations', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_presidential_delegations', 'DELETE'),
  'trusted server can manage delegation lifecycle but cannot delete records'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_adjunct_delegations_one_active_per_titular_idx'
      and indexdef ilike '%unique%')
  and not exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_adjunct_delegations_one_active_pair_idx')
  and exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_adjunct_activations_one_open_idx'),
  'each Secretary or Treasurer assignment can have at most one active adjunct'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_adjunct_delegations'
      and t.tgname = 'organization_adjunct_delegations_validate'
      and not t.tgisinternal),
  'only the active Secretary or Treasurer can appoint their own adjunct'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_adjunct_tasks'
      and t.tgname = 'organization_adjunct_tasks_validate'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_adjunct_tasks'
      and t.tgname = 'organization_adjunct_tasks_reject_mutation'
      and not t.tgisinternal),
  'adjunct task scope is recorded only for active delegations and is immutable'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_adjunct_activations'
      and t.tgname = 'organization_adjunct_activations_validate'
      and not t.tgisinternal),
  'adjunct temporary activation is explicit and tied to an active appointment'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_presidential_delegations'
      and t.tgname = 'organization_presidential_delegations_validate'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_presidential_delegations_one_open_idx'),
  'presidential delegation is separately validated and unique while active'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_adjunct_activations'
      and t.tgname = 'organization_adjunct_activations_record_event'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_presidential_delegations'
      and t.tgname = 'organization_presidential_delegations_record_event'
      and not t.tgisinternal),
  'both temporary activation mechanisms generate audit history'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_temporary_activation_events'
      and t.tgname = 'organization_temporary_activation_events_reject_row_mutation'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_temporary_activation_events'
      and t.tgname = 'organization_temporary_activation_events_reject_truncate'
      and not t.tgisinternal),
  'temporary activation history is append-only'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_memberships'
      and t.tgname = 'organization_memberships_require_office_closure'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_office_assignments'
      and t.tgname = 'organization_office_assignments_close_delegations_first'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_adjunct_delegations'
      and t.tgname = 'organization_adjunct_delegations_close_activation_first'
      and not t.tgisinternal),
  'membership, office and adjunct lifecycles require dependent delegations to close first'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.validate_organization_adjunct_delegation()',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.validate_organization_presidential_delegation()',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.record_temporary_activation_event()',
    'EXECUTE'
  ),
  'browser users cannot invoke internal delegation functions'
);

select * from extensions.finish();
rollback;
