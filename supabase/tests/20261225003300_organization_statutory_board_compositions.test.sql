begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(9);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.get_organization_statutory_board_composition(uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.save_organization_statutory_board_composition(uuid,jsonb,integer)','EXECUTE'),
  'authenticated users can call the scoped statutory composition RPCs'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.get_organization_statutory_board_composition(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.save_organization_statutory_board_composition(uuid,jsonb,integer)','EXECUTE'),
  'anonymous users cannot access statutory composition'
);
select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated','public.organization_statutory_board_compositions','SELECT')
  and not pg_catalog.has_table_privilege('authenticated','public.organization_statutory_board_composition_history','SELECT'),
  'statutory composition tables are not directly readable by clients'
);
select extensions.ok(
  pg_catalog.has_table_privilege('service_role','public.organization_statutory_board_compositions','SELECT')
  and pg_catalog.has_table_privilege('service_role','public.organization_statutory_board_composition_history','INSERT'),
  'service role retains restricted operational table privileges'
);
select extensions.ok(
  exists(select 1 from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='organization_statutory_board_compositions'
      and c.relrowsecurity and c.relforcerowsecurity),
  'current statutory composition enforces row-level security'
);
select extensions.ok(
  exists(select 1 from pg_catalog.pg_class c
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='organization_statutory_board_composition_history'
      and c.relrowsecurity and c.relforcerowsecurity),
  'statutory composition history enforces row-level security'
);
select extensions.ok(
  exists(select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid=t.tgrelid
    join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='organization_statutory_board_composition_history'
      and t.tgname='organization_statutory_board_history_immutable' and not t.tgisinternal),
  'statutory composition history rejects mutation'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.save_organization_statutory_board_composition(uuid,jsonb,integer)'::regprocedure)
    like '%active organization member%',
  'saving a composition validates that holders are active organization members'
);
select extensions.ok(
  pg_catalog.pg_get_functiondef('public.save_organization_statutory_board_composition(uuid,jsonb,integer)'::regprocedure)
    like '%p_expected_version%',
  'saving a composition uses optimistic version control'
);
select * from extensions.finish();
rollback;
