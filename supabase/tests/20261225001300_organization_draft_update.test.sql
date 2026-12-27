-- pgTAP contract for editing only the creator's own organization draft.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(8);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.update_my_organization_draft(uuid,text,text)', 'EXECUTE')
  and not pg_catalog.has_function_privilege('anon', 'public.update_my_organization_draft(uuid,text,text)', 'EXECUTE')
  and not pg_catalog.has_function_privilege('service_role', 'public.update_my_organization_draft(uuid,text,text)', 'EXECUTE'),
  'only authenticated end users can invoke the draft update RPC'
);

select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'update_my_organization_draft'),
  'draft update RPC is SECURITY DEFINER with empty search_path'
);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('53000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'draft-editor@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('53000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'draft-outsider@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());

create temporary table test_editable_organization (id uuid);
grant insert, select on test_editable_organization to authenticated;

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '53000000-0000-4000-8000-000000000001', true);
insert into test_editable_organization
select public.create_organization('Draft before edit', null);
select public.update_my_organization_draft(
  (select id from test_editable_organization),
  'Draft after edit',
  'Draft legal identity'
);
reset role;

select extensions.is(
  (select o.display_name
   from public.organizations o
   join test_editable_organization t on t.id = o.id),
  'Draft after edit',
  'the provisional President can update the draft display name'
);

select extensions.is(
  (select o.legal_name
   from public.organizations o
   join test_editable_organization t on t.id = o.id),
  'Draft legal identity',
  'the provisional President can update the draft legal name'
);

select extensions.is(
  (select pg_catalog.count(*)
   from public.audit_events e
   join test_editable_organization t on t.id = e.resource_id
   where e.action = 'organization.draft_updated'),
  1::bigint,
  'draft edits create an audit event'
);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '53000000-0000-4000-8000-000000000002', true);
select extensions.throws_ok(
  pg_catalog.format(
    'select public.update_my_organization_draft(%L::uuid, %L, null)',
    (select id from test_editable_organization),
    'Unauthorized change'
  ),
  '42501', null,
  'an unrelated account cannot edit another organization draft'
);
reset role;

insert into public.organization_memberships (
  organization_id, account_id, status, joined_on, created_by_account_id
) values (
  (select id from test_editable_organization),
  '53000000-0000-4000-8000-000000000002',
  'active',
  current_date,
  '53000000-0000-4000-8000-000000000001'
);

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, assigned_on, assigned_by_account_id
) values (
  (select id from test_editable_organization),
  '53000000-0000-4000-8000-000000000002',
  'secretary',
  current_date,
  '53000000-0000-4000-8000-000000000001'
);

update public.organizations
set verification_status = 'verified'
where id = (select id from test_editable_organization);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '53000000-0000-4000-8000-000000000001', true);
select extensions.throws_ok(
  pg_catalog.format(
    'select public.update_my_organization_draft(%L::uuid, %L, null)',
    (select id from test_editable_organization),
    'Post-verification change'
  ),
  '42501', null,
  'the draft update RPC refuses changes after verification'
);
reset role;

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organizations', 'UPDATE'),
  'the browser still cannot update organization rows directly'
);

select * from extensions.finish();
rollback;
