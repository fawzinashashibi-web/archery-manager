begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(3);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_organization_statutory_board_composition_history(uuid)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.get_organization_statutory_board_composition_history(uuid)','EXECUTE'),
 'statutory composition history is restricted to authenticated users'
);
select extensions.ok(
 pg_catalog.pg_get_functiondef('public.get_organization_statutory_board_composition_history(uuid)'::regprocedure) like '%limit 25%',
 'statutory composition history is bounded to the latest 25 versions'
);
select extensions.ok(
 pg_catalog.pg_get_functiondef('public.get_organization_statutory_board_composition_history(uuid)'::regprocedure) not like '%changed_by_account_id%'
 and pg_catalog.pg_get_functiondef('public.get_organization_statutory_board_composition_history(uuid)'::regprocedure) not like '%auth.users%',
 'history output does not expose personal identity fields'
);
select * from extensions.finish();
rollback;
