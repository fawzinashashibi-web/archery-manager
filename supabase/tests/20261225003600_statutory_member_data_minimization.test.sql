begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(2);

select extensions.ok(
  pg_catalog.pg_get_functiondef('public.get_organization_statutory_board_composition(uuid)'::regprocedure)
    like '%jsonb_agg(m.account_id order by m.account_id)%'
  and pg_catalog.pg_get_functiondef('public.get_organization_statutory_board_composition(uuid)'::regprocedure)
    not like '%auth.users%',
  'eligible statutory office holders are returned without email or authentication profile data'
);
select extensions.ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.get_organization_statutory_board_composition(uuid)',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'anon',
    'public.get_organization_statutory_board_composition(uuid)',
    'EXECUTE'
  ),
  'the reduced statutory member lookup remains restricted to authenticated users'
);
select * from extensions.finish();
rollback;
