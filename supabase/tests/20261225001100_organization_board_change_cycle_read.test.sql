-- pgTAP contract for participant-scoped board-change cycle reads.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(19);

select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'get_organization_board_change_cycle'),
  'cycle read RPC is SECURITY DEFINER with an empty search_path'
);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.get_organization_board_change_cycle(uuid)', 'EXECUTE')
  and not pg_catalog.has_function_privilege('anon', 'public.get_organization_board_change_cycle(uuid)', 'EXECUTE'),
  'only authenticated users can call the participant-scoped read RPC'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_cycles', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_reports', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_events', 'SELECT'),
  'the RPC does not grant direct browser access to governance tables'
);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('11000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'cycle-president@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('11000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'cycle-treasurer@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('11000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'cycle-secretary-adjunct@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('11000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'cycle-vice-president@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());

insert into public.organizations (id, display_name, created_by_account_id)
values ('21000000-0000-4000-8000-000000000001', 'Cycle read isolation test', '11000000-0000-4000-8000-000000000001');

insert into public.organization_memberships (organization_id, account_id, joined_on, created_by_account_id)
select '21000000-0000-4000-8000-000000000001',
       v.account_id, current_date, '11000000-0000-4000-8000-000000000001'
from (values
  ('11000000-0000-4000-8000-000000000001'::uuid),
  ('11000000-0000-4000-8000-000000000002'::uuid),
  ('11000000-0000-4000-8000-000000000003'::uuid),
  ('11000000-0000-4000-8000-000000000004'::uuid)
) as v(account_id);

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, assigned_on, assigned_by_account_id
) values
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'president', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000001', 'secretary', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000002', 'treasurer', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000004', 'vice_president', current_date, '11000000-0000-4000-8000-000000000001');

insert into public.organization_adjunct_delegations (
  organization_id, titular_assignment_id, adjunct_account_id, assigned_by_account_id, assigned_on
)
select '21000000-0000-4000-8000-000000000001', a.id,
       '11000000-0000-4000-8000-000000000003',
       '11000000-0000-4000-8000-000000000001', current_date
from public.organization_office_assignments a
where a.organization_id = '21000000-0000-4000-8000-000000000001'
  and a.office_code = 'secretary' and a.status = 'active';

insert into public.organization_adjunct_activations (
  delegation_id, activated_by_account_id, activation_reason, starts_at
)
select d.id, '11000000-0000-4000-8000-000000000001',
       'Temporary Secretary replacement for board-change cycle read test',
       pg_catalog.statement_timestamp() - interval '1 minute'
from public.organization_adjunct_delegations d
where d.organization_id = '21000000-0000-4000-8000-000000000001'
  and d.adjunct_account_id = '11000000-0000-4000-8000-000000000003';

insert into public.organization_board_change_cycles (
  id, organization_id, opened_by_account_id
) values (
  '31000000-0000-4000-8000-000000000001',
  '21000000-0000-4000-8000-000000000001',
  '11000000-0000-4000-8000-000000000001'
);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000004', true);
select extensions.throws_ok(
  $q$select public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000099')$q$,
  '42501', null,
  'an unrelated authenticated account cannot probe whether an organization has a board-change cycle'
);

select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000003', true);
select extensions.ok(
  (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ->> 'status') = 'awaiting_confirmation'
  and not (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ->> 'can_submit')::boolean
  and public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') -> 'own_report' = 'null'::jsonb
  and not (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ? 'reports')
  and public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') -> 'confirmed_board_composition' = 'null'::jsonb,
  'the second reporter can see the open cycle but cannot submit before the President''s declaration'
);

reset role;

insert into public.organization_board_change_reports (
  cycle_id, reporter_role, reporter_account_id,
  new_president_account_id, board_composition
) values (
  '31000000-0000-4000-8000-000000000001',
  'president',
  '11000000-0000-4000-8000-000000000001',
  '11000000-0000-4000-8000-000000000002',
  '{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb
);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000003', true);
select extensions.ok(
  (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ->> 'can_submit')::boolean
  and public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') -> 'own_report' = 'null'::jsonb
  and not (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ? 'reports'),
  'the second reporter may submit only after the President''s declaration is recorded'
);

select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000001', true);
select extensions.ok(
  (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') -> 'own_report' ->> 'reporter_role') = 'president'
  and (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') -> 'own_report' -> 'board_composition' -> 'offices' -> 0 ->> 'label') = 'Président'
  and not (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ->> 'can_submit')::boolean,
  'the President sees only their own declaration after submitting it'
);

select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000002', true);
select extensions.throws_ok(
  $q$select public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001')$q$,
  '42501', null,
  'the Treasurer cannot bypass the higher-priority active Secretary Adjunct'
);

select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000004', true);
select extensions.throws_ok(
  $q$select public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001')$q$,
  '42501', null,
  'an unrelated officeholder cannot inspect an open board-change cycle'
);

reset role;

insert into public.organization_board_change_reports (
  cycle_id, reporter_role, reporter_account_id,
  new_president_account_id, board_composition
) values (
  '31000000-0000-4000-8000-000000000001',
  'secretary_adjunct',
  '11000000-0000-4000-8000-000000000003',
  '11000000-0000-4000-8000-000000000002',
  '{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb
);

select extensions.ok(
  (select status = 'confirmed'
   and confirmed_president_account_id = '11000000-0000-4000-8000-000000000002'
   and confirmed_board_composition = '{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb
   from public.organization_board_change_cycles
   where id = '31000000-0000-4000-8000-000000000001'),
  'matching independent reports confirm the snapshot'
);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000002', true);
select extensions.ok(
  (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ->> 'status') = 'confirmed'
  and (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ->> 'confirmed_president_account_id') = '11000000-0000-4000-8000-000000000002'
  and (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') -> 'confirmed_board_composition' -> 'offices' -> 0 ->> 'label') = 'Président',
  'the newly confirmed President can read the final matching snapshot'
);

select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000003', true);
select extensions.ok(
  (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') ->> 'status') = 'confirmed'
  and (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') -> 'own_report' ->> 'reporter_role') = 'secretary_adjunct'
  and (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001') -> 'confirmed_board_composition' -> 'offices' -> 0 ->> 'label') = 'Président',
  'the second independent reporter can see the final confirmed snapshot after submission'
);

select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000004', true);
select extensions.throws_ok(
  $q$select public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001')$q$,
  '42501', null,
  'an unrelated officeholder cannot inspect a confirmed cycle'
);

reset role;

-- When no active Secretary Adjunct exists, the active Treasurer is the next
-- eligible independent reporter for a President who also holds the Secretary role.
insert into public.organizations (id, display_name, created_by_account_id)
values (
  '21000000-0000-4000-8000-000000000002',
  'Treasurer fallback read test',
  '11000000-0000-4000-8000-000000000001'
);

insert into public.organization_memberships (
  organization_id, account_id, joined_on, created_by_account_id
) values
  ('21000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000001', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000002', current_date, '11000000-0000-4000-8000-000000000001');

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, assigned_on, assigned_by_account_id
) values
  ('21000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000001', 'president', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000001', 'secretary', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000002', 'treasurer', current_date, '11000000-0000-4000-8000-000000000001');

insert into public.organization_board_change_cycles (
  id, organization_id, opened_by_account_id
) values (
  '31000000-0000-4000-8000-000000000002',
  '21000000-0000-4000-8000-000000000002',
  '11000000-0000-4000-8000-000000000001'
);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000002', true);
select extensions.ok(
  (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000002') ->> 'required_reporter_role') = 'treasurer'
  and not (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000002') ->> 'can_submit')::boolean,
  'the Treasurer is the second reporter when President and Secretary are the same and no Secretary Adjunct is active'
);
reset role;


-- If the Treasurer's account is suspended, the Treasurer Adjunct is the
-- third independent reporter in the approved fallback order.
insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '11000000-0000-4000-8000-000000000005', 'authenticated', 'authenticated',
  'cycle-treasurer-adjunct@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb,
  pg_catalog.now(), pg_catalog.now()
);

insert into public.organizations (id, display_name, created_by_account_id)
values (
  '21000000-0000-4000-8000-000000000003',
  'Treasurer Adjunct fallback read test',
  '11000000-0000-4000-8000-000000000001'
);

insert into public.organization_memberships (
  organization_id, account_id, joined_on, created_by_account_id
) values
  ('21000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000001', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000002', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000005', current_date, '11000000-0000-4000-8000-000000000001');

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, assigned_on, assigned_by_account_id
) values
  ('21000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000001', 'president', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000001', 'secretary', current_date, '11000000-0000-4000-8000-000000000001'),
  ('21000000-0000-4000-8000-000000000003', '11000000-0000-4000-8000-000000000002', 'treasurer', current_date, '11000000-0000-4000-8000-000000000001');

insert into public.organization_adjunct_delegations (
  organization_id, titular_assignment_id, adjunct_account_id, assigned_by_account_id, assigned_on
)
select '21000000-0000-4000-8000-000000000003', a.id,
       '11000000-0000-4000-8000-000000000005',
       '11000000-0000-4000-8000-000000000002', current_date
from public.organization_office_assignments a
where a.organization_id = '21000000-0000-4000-8000-000000000003'
  and a.office_code = 'treasurer' and a.status = 'active';

insert into public.organization_adjunct_activations (
  delegation_id, activated_by_account_id, activation_reason, starts_at
)
select d.id, '11000000-0000-4000-8000-000000000001',
       'Temporary Treasurer replacement for board-change cycle read test',
       pg_catalog.statement_timestamp() - interval '1 minute'
from public.organization_adjunct_delegations d
where d.organization_id = '21000000-0000-4000-8000-000000000003'
  and d.adjunct_account_id = '11000000-0000-4000-8000-000000000005';

update public.user_accounts
set status = 'suspended'
where id = '11000000-0000-4000-8000-000000000002';

insert into public.organization_board_change_cycles (
  id, organization_id, opened_by_account_id
) values (
  '31000000-0000-4000-8000-000000000003',
  '21000000-0000-4000-8000-000000000003',
  '11000000-0000-4000-8000-000000000001'
);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000005', true);
select extensions.ok(
  (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000003') ->> 'required_reporter_role') = 'treasurer_adjunct'
  and not (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000003') ->> 'can_submit')::boolean,
  'the Treasurer Adjunct is the fallback when the Treasurer account is suspended'
);
reset role;

insert into public.organization_board_change_reports (
  cycle_id, reporter_role, reporter_account_id,
  new_president_account_id, board_composition
) values (
  '31000000-0000-4000-8000-000000000003',
  'president',
  '11000000-0000-4000-8000-000000000001',
  '11000000-0000-4000-8000-000000000005',
  '{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb
);

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000005', true);
select extensions.ok(
  (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000003') ->> 'required_reporter_role') = 'treasurer_adjunct'
  and (public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000003') ->> 'can_submit')::boolean,
  'the Treasurer Adjunct can submit after the President declaration'
);
reset role;

insert into public.organization_board_change_reports (
  cycle_id, reporter_role, reporter_account_id,
  new_president_account_id, board_composition
) values (
  '31000000-0000-4000-8000-000000000003',
  'treasurer_adjunct',
  '11000000-0000-4000-8000-000000000005',
  '11000000-0000-4000-8000-000000000005',
  '{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb
);

select extensions.ok(
  (select status = 'confirmed'
   and confirmed_president_account_id = '11000000-0000-4000-8000-000000000005'
   from public.organization_board_change_cycles
   where id = '31000000-0000-4000-8000-000000000003'),
  'the Treasurer Adjunct report is accepted and confirms the matching composition'
);


set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000002', true);
select extensions.throws_ok(
  $q$select public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000003')$q$,
  '42501', null,
  'a suspended account cannot read a board-change cycle even if it previously held a role'
);
reset role;

-- End the former member's statutory office first; membership closure
-- deliberately refuses to leave an active office assignment behind.
update public.organization_office_assignments
set status = 'ended',
    ended_on = current_date,
    ended_by_account_id = '11000000-0000-4000-8000-000000000001',
    end_reason = 'Governance role ended for access-isolation test'
where organization_id = '21000000-0000-4000-8000-000000000001'
  and account_id = '11000000-0000-4000-8000-000000000004'
  and office_code = 'vice_president'
  and status = 'active';

update public.organization_memberships
set status = 'ended', ended_on = current_date
where organization_id = '21000000-0000-4000-8000-000000000001'
  and account_id = '11000000-0000-4000-8000-000000000004'
  and status = 'active';

set local role authenticated;
select pg_catalog.set_config('request.jwt.claim.sub', '11000000-0000-4000-8000-000000000004', true);
select extensions.throws_ok(
  $q$select public.get_organization_board_change_cycle('21000000-0000-4000-8000-000000000001')$q$,
  '42501', null,
  'a former member cannot read a board-change cycle based only on a historical role assignment'
);
reset role;

select * from extensions.finish();
rollback;
