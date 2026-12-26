begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(4);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.get_organization_board_change_cycle(uuid)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.get_organization_board_change_cycle(uuid)','EXECUTE'),
 'board-change read remains authenticated and participant-scoped'
);
select extensions.ok(
 pg_catalog.pg_get_functiondef('app_private.get_organization_board_change_cycle_unfiltered(uuid)'::regprocedure) like '%current_statutory_composition%'
 and pg_catalog.pg_get_functiondef('app_private.get_organization_board_change_cycle_unfiltered(uuid)'::regprocedure) like '%eligible_members%',
 'the private participant payload retains the statutory baseline and eligible members'
);
select extensions.ok(
 pg_catalog.pg_get_functiondef('public.get_organization_board_change_cycle(uuid)'::regprocedure) like '%has_organization_member_space_access%'
 and pg_catalog.pg_get_functiondef('public.get_organization_board_change_cycle(uuid)'::regprocedure) like '%get_organization_board_change_cycle_unfiltered%',
 'the public wrapper enforces effective Organization-space access before returning the private payload'
);
select extensions.ok(
 pg_catalog.pg_get_functiondef('public.get_organization_board_change_cycle(uuid)'::regprocedure) not like '%auth.users%'
 and pg_catalog.pg_get_functiondef('public.get_organization_board_change_cycle(uuid)'::regprocedure) not like '%email%',
 'board-change workflow does not disclose member emails'
);
select * from extensions.finish();
rollback;
