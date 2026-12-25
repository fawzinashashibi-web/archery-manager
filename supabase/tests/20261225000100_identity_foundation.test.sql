-- Structural security contract for the first V2 migration.
-- Run with: supabase test db
do $$
declare
  rls_enabled boolean;
  rls_forced boolean;
begin
  select c.relrowsecurity, c.relforcerowsecurity
    into rls_enabled, rls_forced
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname = 'user_accounts';

  if rls_enabled is distinct from true then
    raise exception 'user_accounts must have RLS enabled';
  end if;

  if rls_forced is distinct from true then
    raise exception 'user_accounts must have FORCE ROW LEVEL SECURITY';
  end if;

  if not pg_catalog.has_table_privilege('authenticated', 'public.user_accounts', 'SELECT') then
    raise exception 'authenticated role must be able to select its own account through RLS';
  end if;

  if pg_catalog.has_table_privilege('authenticated', 'public.user_accounts', 'INSERT')
     or pg_catalog.has_table_privilege('authenticated', 'public.user_accounts', 'UPDATE')
     or pg_catalog.has_table_privilege('authenticated', 'public.user_accounts', 'DELETE') then
    raise exception 'authenticated role must not mutate account lifecycle rows directly';
  end if;

  if exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'user_accounts'
      and cmd in ('INSERT', 'UPDATE', 'DELETE', 'ALL')
  ) then
    raise exception 'user_accounts must not expose direct write policies';
  end if;

  if not exists (
    select 1
    from pg_catalog.pg_policies
    where schemaname = 'public'
      and tablename = 'user_accounts'
      and policyname = 'users_can_read_their_own_account'
      and cmd = 'SELECT'
      and roles @> array['authenticated']::name[]
  ) then
    raise exception 'own-account SELECT policy is missing';
  end if;
end;
$$;
