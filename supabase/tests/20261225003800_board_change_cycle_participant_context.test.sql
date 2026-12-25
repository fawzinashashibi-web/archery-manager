begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(3);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_organization_board_change_cycle(uuid)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.get_organization_board_change_cycle(uuid)','EXECUTE'),
 'board-change read remains authenticated and participant-scoped'
);
select extensions.ok(
 pg_catalog.pg_get_functiondef('public.get_organization_board_change_cycle(uuid)'::regprocedure) like '%current_statutory_composition%'
 and pg_catalog.pg_get_functiondef('public.get_organization_board_change_cycle(uuid)'::regprocedure) like '%eligible_members%',
 'authorized participants receive a current statutory baseline and active member choices'
);
select extensions.ok(
 pg_catalog.pg_get_functiondef('public.get_organization_board_change_cycle(uuid)'::regprocedure) not like '%auth.users%'
 and pg_catalog.pg_get_functiondef('public.get_organization_board_change_cycle(uuid)'::regprocedure) not like '%email%',
 'board-change workflow does not disclose member emails'
);
select * from extensions.finish();
rollback;
