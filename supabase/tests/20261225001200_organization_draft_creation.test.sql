-- pgTAP contract for draft organization creation and provisional founder access.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(15);

select extensions.ok(
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'organizations'
      and column_name = 'verification_status'
      and column_default like '%draft%'
      and is_nullable = 'NO'
  ),
  'organizations start in the draft verification state'
);

select extensions.ok(
  exists (
    select 1 from information_schema.columns
    where table_schema = 'public'
      and table_name = 'federations'
      and column_name = 'verification_status'
      and column_default like '%draft%'
      and is_nullable = 'NO'
  ),
  'federations start in the draft verification state'
);

select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app_private' and p.proname = 'create_organization'),
  'organization creation implementation remains SECURITY DEFINER with empty search_path'
);

select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'get_my_organizations'),
  'organization list RPC is SECURITY DEFINER with empty search_path'
);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.get_my_organizations()', 'EXECUTE')
  and not pg_catalog.has_function_privilege('anon', 'public.get_my_organizations()', 'EXECUTE')
  and not pg_catalog.has_function_privilege('service_role', 'public.get_my_organizations()', 'EXECUTE'),
  'only authenticated end users can call the own-organizations RPC'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organizations', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_memberships', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_office_assignments', 'SELECT'),
  'browser users still have no direct access to organization, membership or responsibility tables'
);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('51000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'founder@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('51000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'other@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());

create temporary table test_created_organization (id uuid);
grant insert, select on test_created_organization to authenticated;

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000001', true);
insert into test_created_organization
select public.create_organization('Founder draft organization', 'Founder draft legal name');

select extensions.is(
  (select pg_catalog.count(*) from test_created_organization),
  1::bigint,
  'an authenticated active account can create one draft organization'
);

reset role;

select extensions.is(
  (select o.verification_status
   from public.organizations o
   join test_created_organization t on t.id = o.id),
  'draft',
  'the new organization is explicitly a draft'
);

select extensions.is(
  (select o.created_by_account_id
   from public.organizations o
   join test_created_organization t on t.id = o.id),
  '51000000-0000-4000-8000-000000000001'::uuid,
  'the creator is recorded as the originating account'
);

select extensions.is(
  (select pg_catalog.count(*)
   from public.organization_memberships m
   join test_created_organization t on t.id = m.organization_id
   where m.account_id = '51000000-0000-4000-8000-000000000001'
     and m.status = 'active'),
  1::bigint,
  'the creator receives one active founding membership'
);

select extensions.is(
  (select pg_catalog.count(*)
   from public.organization_membership_events e
   join test_created_organization t on t.id = e.organization_id
   where e.account_id = '51000000-0000-4000-8000-000000000001'
     and e.event_type = 'membership_recorded'
     and e.source_kind = 'system'
     and e.metadata ->> 'reason' = 'founding_creator'),
  1::bigint,
  'the founding membership is recorded in immutable history as a system founding event'
);

select extensions.is(
  (select pg_catalog.count(*)
   from public.organization_office_assignments a
   join test_created_organization t on t.id = a.organization_id
   where a.account_id = '51000000-0000-4000-8000-000000000001'
     and a.office_code = 'president'
     and a.status = 'active'),
  1::bigint,
  'the creator becomes the provisional President application responsibility holder'
);

select extensions.is(
  (select pg_catalog.count(*)
   from public.organization_office_assignments a
   join test_created_organization t on t.id = a.organization_id
   where a.office_code in ('secretary', 'treasurer', 'it_manager')),
  0::bigint,
  'the creation RPC does not fabricate the other mandatory responsibilities'
);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000001', true);
select extensions.ok(
  exists (
    select 1 from public.get_my_organizations() o
    join test_created_organization t on t.id = o.organization_id
    where o.verification_status = 'draft'
      and o.is_provisional
      and 'president' = any(o.responsibilities)
  ),
  'the founder can list the draft organization and sees only their own active responsibility'
);

select pg_catalog.set_config('request.jwt.claim.sub', '51000000-0000-4000-8000-000000000002', true);
select extensions.is(
  (select pg_catalog.count(*) from public.get_my_organizations()),
  0::bigint,
  'an unrelated authenticated account cannot list the founder organization'
);

reset role;

select * from extensions.finish();
rollback;
