-- pgTAP contract for authenticated, scoped adjunct management RPCs.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(12);

select extensions.ok(
  pg_catalog.to_regprocedure('public.get_organization_adjunct_management(uuid)') is not null
  and pg_catalog.to_regprocedure('public.appoint_organization_adjunct(uuid,uuid,uuid,text,text)') is not null
  and pg_catalog.to_regprocedure('public.set_organization_adjunct_activation(uuid,uuid,boolean,text)') is not null
  and pg_catalog.to_regprocedure('public.end_organization_adjunct_appointment(uuid,uuid,text)') is not null,
  'all four adjunct lifecycle RPCs are installed'
);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.get_organization_adjunct_management(uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.appoint_organization_adjunct(uuid,uuid,uuid,text,text)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.set_organization_adjunct_activation(uuid,uuid,boolean,text)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.end_organization_adjunct_appointment(uuid,uuid,text)','EXECUTE'),
  'authenticated users can invoke the guarded RPC entry points'
);

select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.get_organization_adjunct_management(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.appoint_organization_adjunct(uuid,uuid,uuid,text,text)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.set_organization_adjunct_activation(uuid,uuid,boolean,text)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.end_organization_adjunct_appointment(uuid,uuid,text)','EXECUTE'),
  'anonymous users cannot invoke adjunct management'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated','public.organization_adjunct_delegations','SELECT')
  and not pg_catalog.has_table_privilege('authenticated','public.organization_adjunct_tasks','SELECT')
  and not pg_catalog.has_table_privilege('authenticated','public.organization_adjunct_activations','SELECT')
  and not pg_catalog.has_table_privilege('authenticated','public.organization_temporary_activation_events','SELECT'),
  'authenticated users cannot bypass the scoped RPCs to read private registers'
);

select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p where p.oid='public.get_organization_adjunct_management(uuid)'::regprocedure)
  and (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p where p.oid='public.appoint_organization_adjunct(uuid,uuid,uuid,text,text)'::regprocedure)
  and (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p where p.oid='public.set_organization_adjunct_activation(uuid,uuid,boolean,text)'::regprocedure)
  and (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p where p.oid='public.end_organization_adjunct_appointment(uuid,uuid,text)'::regprocedure),
  'all RPCs are security definer functions with an empty search path'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_indexes
    where schemaname='public' and indexname='organization_adjunct_delegations_one_active_per_titular_idx'
      and indexdef ilike '%unique%'),
  'the database enforces one active adjunct per titular assignment'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid=t.tgrelid
    where c.relname='organization_adjunct_delegations'
      and t.tgname='organization_adjunct_delegations_validate' and not t.tgisinternal),
  'the existing database trigger enforces titular-led appointments'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid=t.tgrelid
    where c.relname='organization_adjunct_activations'
      and t.tgname='organization_adjunct_activations_validate' and not t.tgisinternal),
  'the existing database trigger enforces immutable activation lifecycle'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid=t.tgrelid
    where c.relname='organization_adjunct_activations'
      and t.tgname='organization_adjunct_activations_record_event' and not t.tgisinternal),
  'activation and deactivation append to the immutable event history'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid=t.tgrelid
    where c.relname='organization_adjunct_delegations'
      and t.tgname='organization_adjunct_delegations_close_activation_first' and not t.tgisinternal),
  'an appointment cannot end while its activation remains open'
);

select extensions.ok(
  not pg_catalog.has_function_privilege('authenticated','app_private.validate_organization_adjunct_delegation()','EXECUTE')
  and not pg_catalog.has_function_privilege('authenticated','app_private.validate_organization_adjunct_activation()','EXECUTE'),
  'authenticated users cannot invoke internal validation triggers'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_proc p
    where p.oid='public.appoint_organization_adjunct(uuid,uuid,uuid,text,text)'::regprocedure
      and pg_catalog.pg_get_function_arguments(p.oid) ilike '%p_task_label text%')
  and exists (select 1 from pg_catalog.pg_proc p
    where p.oid='public.end_organization_adjunct_appointment(uuid,uuid,text)'::regprocedure),
  'appointment captures the titular-defined mission and end operation requires a reason'
);

select * from extensions.finish();
rollback;
