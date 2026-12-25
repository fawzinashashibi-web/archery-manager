-- pgTAP security contract for the first V2 migration.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(6);

select extensions.ok(
  (select c.relrowsecurity from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='user_accounts'),
  'RLS is enabled on user_accounts'
);

select extensions.ok(
  (select c.relforcerowsecurity from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='user_accounts'),
  'RLS is forced on user_accounts'
);

select extensions.ok(
  pg_catalog.has_table_privilege('authenticated', 'public.user_accounts', 'SELECT'),
  'authenticated can issue SELECT, subject to the own-row policy'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.user_accounts', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.user_accounts', 'UPDATE')
  and not pg_catalog.has_table_privilege('authenticated', 'public.user_accounts', 'DELETE'),
  'authenticated cannot directly mutate account lifecycle rows'
);

select extensions.is_empty(
  $$select policyname from pg_catalog.pg_policies
    where schemaname='public' and tablename='user_accounts'
      and cmd in ('INSERT','UPDATE','DELETE','ALL')$$,
  'no direct write policies exist'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_policies
    where schemaname='public'
      and tablename='user_accounts'
      and policyname='users_can_read_their_own_account'
      and cmd='SELECT'
      and roles @> array['authenticated']::name[]
  ),
  'the own-account SELECT policy exists'
);

select * from extensions.finish();
rollback;
