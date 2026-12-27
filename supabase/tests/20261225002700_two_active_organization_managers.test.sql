-- pgTAP contract for the two-active-manager invariant in verified organizations.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(7);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'app_private'
      and p.proname = 'organization_has_two_active_managers'
      and p.prosecdef
      and p.proconfig @> array['search_path=""']
  ),
  'manager count is calculated by a restricted SECURITY DEFINER function'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.organization_has_two_active_managers(uuid)',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'anon',
    'app_private.organization_has_two_active_managers(uuid)',
    'EXECUTE'
  ),
  'browser roles cannot call the internal manager-count function'
);

select extensions.ok(
  exists (
    select 1 from pg_catalog.pg_trigger
    where tgname = 'organizations_require_two_active_managers'
      and tgdeferrable and tginitdeferred
  ),
  'verification is deferred until the organization transaction is complete'
);

select extensions.ok(
  (select pg_catalog.count(*) = 6
   from pg_catalog.pg_trigger
   where tgname in (
     'memberships_preserve_two_active_managers',
     'office_assignments_preserve_two_active_managers',
     'adjunct_delegations_preserve_two_active_managers',
     'adjunct_activations_preserve_two_active_managers',
     'presidential_delegations_preserve_two_active_managers',
     'account_status_preserves_two_active_managers'
   )
   and tgdeferrable and tginitdeferred),
  'membership, responsibility, adjunct, VP and account changes preserve the invariant'
);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('52000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'manager-one@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('52000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'manager-two@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());

insert into public.organizations (
  id, display_name, legal_name, created_by_account_id, verification_status
) values (
  '22000000-0000-4000-8000-000000000001',
  'Two-manager test organization',
  null,
  '52000000-0000-4000-8000-000000000001',
  'draft'
);

insert into public.organization_memberships (
  organization_id, account_id, status, joined_on, created_by_account_id
) values (
  '22000000-0000-4000-8000-000000000001',
  '52000000-0000-4000-8000-000000000001',
  'active',
  current_date,
  '52000000-0000-4000-8000-000000000001'
);

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, status, assigned_on, assigned_by_account_id
) values (
  '22000000-0000-4000-8000-000000000001',
  '52000000-0000-4000-8000-000000000001',
  'president',
  'active',
  current_date,
  '52000000-0000-4000-8000-000000000001'
);

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, status, assigned_on, assigned_by_account_id
) values (
  '22000000-0000-4000-8000-000000000001',
  '52000000-0000-4000-8000-000000000001',
  'secretary',
  'active',
  current_date,
  '52000000-0000-4000-8000-000000000001'
);

select extensions.ok(
  not app_private.organization_has_two_active_managers(
    '22000000-0000-4000-8000-000000000001'
  ),
  'one person holding both President and Secretary responsibilities still counts as only one manager'
);

insert into public.organization_memberships (
  organization_id, account_id, status, joined_on, created_by_account_id
) values (
  '22000000-0000-4000-8000-000000000001',
  '52000000-0000-4000-8000-000000000002',
  'active',
  current_date,
  '52000000-0000-4000-8000-000000000001'
);

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, status, assigned_on, assigned_by_account_id
) values (
  '22000000-0000-4000-8000-000000000001',
  '52000000-0000-4000-8000-000000000002',
  'treasurer',
  'active',
  current_date,
  '52000000-0000-4000-8000-000000000001'
);

select extensions.ok(
  app_private.organization_has_two_active_managers(
    '22000000-0000-4000-8000-000000000001'
  ),
  'two distinct active application managers satisfy the requirement'
);

update public.organizations
set verification_status = 'verified'
where id = '22000000-0000-4000-8000-000000000001';

select extensions.is(
  (select verification_status
   from public.organizations
   where id = '22000000-0000-4000-8000-000000000001'),
  'verified',
  'an organization with two distinct active managers can be verified'
);

select * from extensions.finish();
rollback;
