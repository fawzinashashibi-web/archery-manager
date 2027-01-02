begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(4);

select extensions.ok(
  pg_catalog.to_regprocedure('public.renew_organization_local_member_period_with_decision(uuid,uuid,date,date,text,text)') is not null,
  'local member renewal requires a decision-aware RPC'
);
select extensions.ok(
  pg_catalog.has_function_privilege(
    'authenticated',
    'public.renew_organization_local_member_period_with_decision(uuid,uuid,date,date,text,text)',
    'EXECUTE'
  ),
  'authenticated membership administrators can invoke the guarded renewal RPC'
);
select extensions.ok(
  not pg_catalog.has_function_privilege(
    'anon',
    'public.renew_organization_local_member_period_with_decision(uuid,uuid,date,date,text,text)',
    'EXECUTE'
  ),
  'anonymous visitors cannot renew local memberships'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef(
    'public.renew_organization_local_member_period_with_decision(uuid,uuid,date,date,text,text)'::regprocedure
  ) like '%decision_kind%'
    and pg_catalog.pg_get_functiondef(
    'public.renew_organization_local_member_period_with_decision(uuid,uuid,date,date,text,text)'::regprocedure
  ) like '%membership_renewed%'),
  'renewal decision evidence is attached to the immutable membership history'
);

select * from extensions.finish();
rollback;
