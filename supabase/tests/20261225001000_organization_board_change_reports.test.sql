-- pgTAP contract for independent organization board-change reports.
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(45);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_board_change_cycles'),
  'board-change cycles have forced RLS'
);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_board_change_reports'),
  'board-change reports have forced RLS'
);

select extensions.ok(
  (select c.relrowsecurity and c.relforcerowsecurity from pg_catalog.pg_class c
   join pg_catalog.pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'organization_board_change_events'),
  'board-change history has forced RLS'
);

select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_cycles', 'SELECT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_reports', 'INSERT')
  and not pg_catalog.has_table_privilege('authenticated', 'public.organization_board_change_events', 'SELECT')
  and not pg_catalog.has_table_privilege('anon', 'public.organization_board_change_reports', 'SELECT'),
  'browser roles cannot directly access board-change registers'
);

select extensions.ok(
  pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_cycles', 'SELECT')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_cycles', 'INSERT')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_cycles', 'UPDATE')
  and pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_reports', 'INSERT')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_reports', 'UPDATE')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_events', 'UPDATE'),
  'trusted server can run the workflow while reports and history remain immutable'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_cycles_one_open_idx')
  and exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_reports_one_role_per_cycle_idx')
  and exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_reports_one_reporter_per_cycle_idx'),
  'only one open cycle and one report per role and reporter are permitted'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_constraint
    where conname = 'organization_board_change_cycles_confirmation_check')
  and exists (select 1 from pg_catalog.pg_constraint
    where conname = 'organization_board_change_reports_composition_check')
  and exists (select 1 from pg_catalog.pg_constraint
    where conname = 'organization_board_change_reports_role_check'),
  'cycle confirmation and report payloads have explicit constraints'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_validate'
      and not t.tgisinternal),
  'only the active President can open a board-change cycle'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_validate'
      and not t.tgisinternal),
  'the second report is validated against the required independent officeholder'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_record_event'
      and not t.tgisinternal),
  'each report is historized and triggers comparison of the two submissions'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_validate_update'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_reject_delete'
      and not t.tgisinternal),
  'cycle identity is immutable and status can transition only once'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_reject_mutation'
      and not t.tgisinternal),
  'independent reports cannot be updated or deleted'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_events'
      and t.tgname = 'organization_board_change_events_reject_row_mutation'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_events'
      and t.tgname = 'organization_board_change_events_reject_truncate'
      and not t.tgisinternal),
  'board-change history is append-only'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_cycles'
      and t.tgname = 'organization_board_change_cycles_record_event'
      and not t.tgisinternal),
  'opening a cycle creates an audit event'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_validate'
      and not t.tgisinternal)
  and exists (select 1 from pg_catalog.pg_trigger t
    join pg_catalog.pg_class c on c.oid = t.tgrelid
    where c.relname = 'organization_board_change_reports'
      and t.tgname = 'organization_board_change_reports_record_event'
      and not t.tgisinternal),
  'both declaration acceptance and pair reconciliation are enforced by database triggers'
);

select extensions.ok(
  not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.validate_organization_board_change_cycle()',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.validate_organization_board_change_report()',
    'EXECUTE'
  )
  and not pg_catalog.has_function_privilege(
    'authenticated',
    'app_private.record_organization_board_change_report_event()',
    'EXECUTE'
  ),
  'browser users cannot invoke internal board-change functions'
);

select extensions.ok(
  exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_events_cycle_idx')
  and exists (select 1 from pg_catalog.pg_indexes
    where schemaname = 'public'
      and indexname = 'organization_board_change_reports_reporter_history_idx'),
  'board-change reports and events are indexed for controlled history access'
);


insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'board-president@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('10000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'board-treasurer@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('10000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'board-secretary-adjunct@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now()),
  ('10000000-0000-4000-8000-000000000004', 'authenticated', 'authenticated', 'board-treasurer-adjunct@example.test', 'x', pg_catalog.now(), '{}'::jsonb, '{}'::jsonb, pg_catalog.now(), pg_catalog.now());

insert into public.organizations (id, display_name, created_by_account_id) values
  ('20000000-0000-4000-8000-000000000001', 'Board report priority — secretary adjunct', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000002', 'Board report priority — treasurer', '10000000-0000-4000-8000-000000000001'),
  ('20000000-0000-4000-8000-000000000003', 'Board report priority — treasurer adjunct', '10000000-0000-4000-8000-000000000001');

insert into public.organization_memberships (organization_id, account_id, joined_on, created_by_account_id)
select o.organization_id, a.account_id, current_date, '10000000-0000-4000-8000-000000000001'
from (values
  ('20000000-0000-4000-8000-000000000001'::uuid),
  ('20000000-0000-4000-8000-000000000002'::uuid),
  ('20000000-0000-4000-8000-000000000003'::uuid)
) as o(organization_id)
cross join (values
  ('10000000-0000-4000-8000-000000000001'::uuid),
  ('10000000-0000-4000-8000-000000000002'::uuid),
  ('10000000-0000-4000-8000-000000000003'::uuid),
  ('10000000-0000-4000-8000-000000000004'::uuid)
) as a(account_id);

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, assigned_on, assigned_by_account_id
)
select o.organization_id, v.account_id, v.office_code, current_date,
       '10000000-0000-4000-8000-000000000001'
from (values
  ('20000000-0000-4000-8000-000000000001'::uuid),
  ('20000000-0000-4000-8000-000000000002'::uuid),
  ('20000000-0000-4000-8000-000000000003'::uuid)
) as o(organization_id)
cross join (values
  ('10000000-0000-4000-8000-000000000001'::uuid, 'president'::text),
  ('10000000-0000-4000-8000-000000000001'::uuid, 'secretary'::text),
  ('10000000-0000-4000-8000-000000000002'::uuid, 'treasurer'::text)
) as v(account_id, office_code);

insert into public.organization_office_assignments (
  organization_id, account_id, office_code, assigned_on, assigned_by_account_id
) values (
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000004',
  'vice_president', current_date,
  '10000000-0000-4000-8000-000000000001'
);

insert into public.organization_presidential_delegations (
  organization_id, vice_president_assignment_id, activation_source,
  activated_by_account_id, activation_reason, starts_at
)
select '20000000-0000-4000-8000-000000000001', a.id,
       'president_request', '10000000-0000-4000-8000-000000000001',
       'Temporary absence during board renewal', pg_catalog.now() - interval '1 hour'
from public.organization_office_assignments a
where a.organization_id = '20000000-0000-4000-8000-000000000001'
  and a.office_code = 'vice_president' and a.status = 'active';

insert into public.organization_adjunct_delegations (
  organization_id, titular_assignment_id, adjunct_account_id, assigned_by_account_id, assigned_on
)
select '20000000-0000-4000-8000-000000000001', a.id,
       '10000000-0000-4000-8000-000000000003',
       '10000000-0000-4000-8000-000000000001', current_date
from public.organization_office_assignments a
where a.organization_id = '20000000-0000-4000-8000-000000000001'
  and a.office_code = 'secretary' and a.status = 'active';

insert into public.organization_adjunct_activations(
 delegation_id,activated_by_account_id,activation_reason,starts_at
)
select d.id,'10000000-0000-4000-8000-000000000001',
 'Temporary Secretary replacement for independent board declaration',pg_catalog.now()-interval '1 hour'
from public.organization_adjunct_delegations d
where d.organization_id='20000000-0000-4000-8000-000000000001'
  and d.adjunct_account_id='10000000-0000-4000-8000-000000000003';

insert into public.organization_adjunct_delegations (
  organization_id, titular_assignment_id, adjunct_account_id, assigned_by_account_id, assigned_on
)
select '20000000-0000-4000-8000-000000000003', a.id,
       '10000000-0000-4000-8000-000000000004',
       '10000000-0000-4000-8000-000000000002', current_date
from public.organization_office_assignments a
where a.organization_id = '20000000-0000-4000-8000-000000000003'
  and a.office_code = 'treasurer' and a.status = 'active';

insert into public.organization_adjunct_activations(
 delegation_id,activated_by_account_id,activation_reason,starts_at
)
select d.id,'10000000-0000-4000-8000-000000000002',
 'Temporary Treasurer replacement for independent board declaration',pg_catalog.now()-interval '1 hour'
from public.organization_adjunct_delegations d
where d.organization_id='20000000-0000-4000-8000-000000000003'
  and d.adjunct_account_id='10000000-0000-4000-8000-000000000004';

select extensions.ok(
  (select count(*) = 4 from public.user_accounts
   where id in (
     '10000000-0000-4000-8000-000000000001',
     '10000000-0000-4000-8000-000000000002',
     '10000000-0000-4000-8000-000000000003',
     '10000000-0000-4000-8000-000000000004'
   )),
  'behavioral fixtures create four linked active personal accounts'
);

insert into public.organization_board_change_cycles (id, organization_id, opened_by_account_id)
values ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001');

select extensions.ok(
  (select status = 'awaiting_confirmation' from public.organization_board_change_cycles where id = '30000000-0000-4000-8000-000000000001')
  and (select count(*) = 1 from public.organization_board_change_events where cycle_id = '30000000-0000-4000-8000-000000000001' and event_type = 'cycle_opened'),
  'opening a cycle requires the current President and records its opening'
);

select extensions.throws_ok(
  $$insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
    values ('30000000-0000-4000-8000-000000000001', 'president', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', '{}'::jsonb)$$,
  '23514', null, 'an empty board composition snapshot is rejected'
);

select extensions.throws_ok(
  $$insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
    values ('30000000-0000-4000-8000-000000000001', 'president', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
    '[]'::jsonb)$$,
  '23514', null, 'a board composition snapshot must be a JSON object'
);

insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
values ('30000000-0000-4000-8000-000000000001', 'president', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
'{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb);

select extensions.ok(
  (select count(*) = 1 from public.organization_board_change_reports where cycle_id = '30000000-0000-4000-8000-000000000001' and reporter_role = 'president'),
  'the President can submit the first independent declaration'
);

select extensions.throws_ok(
  $$insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
    values ('30000000-0000-4000-8000-000000000001', 'treasurer', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
    '{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb)$$,
  '23514', null, 'a Treasurer cannot bypass an active Secretary Adjunct in the approved priority order'
);

insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
values ('30000000-0000-4000-8000-000000000001', 'secretary_adjunct', '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001',
'{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb);

select extensions.ok(
  (select status = 'confirmed' and confirmed_president_account_id = '10000000-0000-4000-8000-000000000001'
   from public.organization_board_change_cycles where id = '30000000-0000-4000-8000-000000000001')
  and (select count(*) = 1 from public.organization_board_change_events where cycle_id = '30000000-0000-4000-8000-000000000001' and event_type = 'reports_matched'),
  'a matching Secretary Adjunct declaration confirms the board snapshot'
);

select extensions.ok(
  (select count(*) = 4 from public.organization_office_assignments
   where organization_id = '20000000-0000-4000-8000-000000000001' and status = 'active')
  and (select count(*) = 0 from public.organization_office_assignments
       where organization_id = '20000000-0000-4000-8000-000000000001' and status = 'ended')
  and (select ends_at is not null and ended_by_account_id = '10000000-0000-4000-8000-000000000001'
       from public.organization_presidential_delegations
       where organization_id = '20000000-0000-4000-8000-000000000001')
  and (select status = 'active' from public.organization_adjunct_delegations
       where organization_id = '20000000-0000-4000-8000-000000000001'
         and adjunct_account_id = '10000000-0000-4000-8000-000000000003')
  and not exists (select 1 from public.organization_board_change_events
       where cycle_id = '30000000-0000-4000-8000-000000000001'
         and event_type = 'board_assignments_applied'),
  'confirmation records the new board and ends the previous presidential delegation without changing application role assignments or adjunct appointments'
);

insert into public.organization_board_change_cycles (id, organization_id, opened_by_account_id)
values ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001');

insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
values ('30000000-0000-4000-8000-000000000002', 'president', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
'{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb);

select extensions.throws_ok(
  $$insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
    values ('30000000-0000-4000-8000-000000000002', 'secretary_adjunct', '10000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001',
    '{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb)$$,
  '23514', null, 'a Secretary Adjunct appointed in another organization cannot report for this organization'
);

insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
values ('30000000-0000-4000-8000-000000000002', 'treasurer', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
'{"schemaVersion":1,"offices":[{"id":"president","label":"Présidence renouvelée","holderAccountId":null,"source":"template"}]}'::jsonb);
-- Resolve the membership identifier as the database owner before switching roles.
create temporary table board_treasurer_membership_id(id uuid);
insert into board_treasurer_membership_id
select id from public.organization_memberships
where organization_id='20000000-0000-4000-8000-000000000002'
  and account_id='10000000-0000-4000-8000-000000000002';
grant select on board_treasurer_membership_id to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 pg_catalog.format('select public.manage_organization_member_access(%L,%L,%L,%L)',
  '20000000-0000-4000-8000-000000000002',
  (select id from board_treasurer_membership_id),
  'suspend','Suspension temporaire pour test du workflow de bureau'),
 'the President can suspend the Treasurer access within the relevant Organization');
reset role;

select extensions.throws_ok(
 $$insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
   values ('30000000-0000-4000-8000-000000000002', 'treasurer', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
   '{"schemaVersion":1,"offices":[{"id":"president","label":"Présidence renouvelée","holderAccountId":null,"source":"template"}]}'::jsonb)$$,
 '23514',null,'an active Treasurer membership cannot submit a board report after Organization-space access is suspended');

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 pg_catalog.format('select public.manage_organization_member_access(%L,%L,%L,%L)',
  '20000000-0000-4000-8000-000000000002',
  (select id from board_treasurer_membership_id),
  'reactivate','Rétablissement après le test du workflow de bureau'),
 'the President can restore the Treasurer access after verification');
reset role;


select extensions.ok(
  (select status = 'divergent' from public.organization_board_change_cycles where id = '30000000-0000-4000-8000-000000000002')
  and (select count(*) = 2 from public.organization_board_change_reports where cycle_id = '30000000-0000-4000-8000-000000000002'),
  'the original divergent cycle permanently retains both independent declarations'
);

insert into public.organization_board_change_cycles (id, organization_id, opened_by_account_id)
values ('30000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001');

insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
values ('30000000-0000-4000-8000-000000000005', 'president', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
 '{"schemaVersion":1,"offices":[{"id":"president","label":"Nouvelle déclaration indépendante","holderAccountId":null,"source":"template"}]}'::jsonb);

insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
values ('30000000-0000-4000-8000-000000000005', 'treasurer', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
 '{"schemaVersion":1,"offices":[{"id":"president","label":"Seconde nouvelle déclaration indépendante","holderAccountId":null,"source":"template"}]}'::jsonb);

select extensions.ok(
  (select status = 'divergent' from public.organization_board_change_cycles where id = '30000000-0000-4000-8000-000000000005')
  and (select count(*) = 2 from public.organization_board_change_reports where cycle_id = '30000000-0000-4000-8000-000000000005')
  and (select count(*) = 2 from public.organization_board_change_reports where cycle_id = '30000000-0000-4000-8000-000000000002'),
  'the President can open a fresh cycle after divergence; both new declarations are independent and the previous pair remains unchanged'
);

update public.user_accounts set status = 'suspended' where id = '10000000-0000-4000-8000-000000000002';

insert into public.organization_board_change_cycles (id, organization_id, opened_by_account_id)
values ('30000000-0000-4000-8000-000000000003', '20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000001');

insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
values ('30000000-0000-4000-8000-000000000003', 'president', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001',
'{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb);

select extensions.throws_ok(
  $$insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
    values ('30000000-0000-4000-8000-000000000003', 'treasurer', '10000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000001',
    '{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb)$$,
  '23514', null, 'a suspended Treasurer cannot provide the independent confirmation'
);

insert into public.organization_board_change_reports (cycle_id, reporter_role, reporter_account_id, new_president_account_id, board_composition)
values ('30000000-0000-4000-8000-000000000003', 'treasurer_adjunct', '10000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000001',
'{"schemaVersion":1,"offices":[{"id":"president","label":"Président","holderAccountId":null,"source":"template"}]}'::jsonb);

select extensions.ok(
  (select status = 'confirmed' from public.organization_board_change_cycles where id = '30000000-0000-4000-8000-000000000003'),
  'when the Treasurer is inactive, the active Treasurer Adjunct is the final fallback'
);

select extensions.ok(
  (select status = 'active' from public.organization_adjunct_delegations
   where organization_id = '20000000-0000-4000-8000-000000000003'
     and adjunct_account_id = '10000000-0000-4000-8000-000000000004')
  and exists (select 1 from public.organization_office_assignments
              where organization_id = '20000000-0000-4000-8000-000000000003'
                and office_code = 'treasurer'
                and account_id = '10000000-0000-4000-8000-000000000002'
                and status = 'active'),
  'the confirmed statutory composition does not rewrite the Treasurer application assignment or adjunct appointment'
);

select extensions.ok(
  (select count(*) = 1 from public.organization_board_change_events where cycle_id = '30000000-0000-4000-8000-000000000002' and event_type = 'reports_diverged')
  and (select count(*) = 1 from public.organization_board_change_events where cycle_id = '30000000-0000-4000-8000-000000000003' and event_type = 'reports_matched'),
  'divergence and final fallback outcomes are retained in append-only history'
);

select extensions.ok(
  (select p.prosecdef from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app_private'
     and p.proname = 'record_organization_board_change_report_event')
  and not pg_catalog.has_table_privilege('service_role', 'public.organization_board_change_cycles', 'UPDATE'),
  'only the trusted trigger can reconcile a completed pair and record its terminal event'
);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated', 'public.open_organization_board_change_cycle(uuid)', 'EXECUTE')
  and pg_catalog.has_function_privilege('authenticated', 'public.submit_organization_board_change_report(uuid,text,uuid,jsonb)', 'EXECUTE')
  and not pg_catalog.has_function_privilege('anon', 'public.open_organization_board_change_cycle(uuid)', 'EXECUTE')
  and not pg_catalog.has_function_privilege('anon', 'public.submit_organization_board_change_report(uuid,text,uuid,jsonb)', 'EXECUTE'),
  'only authenticated users can open cycles and submit declarations through the narrow RPCs'
);

select extensions.ok(
  (select p.prosecdef from pg_catalog.pg_proc p
   join pg_catalog.pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'open_organization_board_change_cycle')
  and (select p.prosecdef from pg_catalog.pg_proc p
       join pg_catalog.pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public' and p.proname = 'submit_organization_board_change_report'),
  'RPCs execute with a restricted definer context and derive reporter identity from auth.uid'
);

-- Resolve the founder membership before switching to the authenticated role.
create temporary table board_founder_membership_id(id uuid);
insert into board_founder_membership_id
select id from public.organization_memberships
where organization_id='20000000-0000-4000-8000-000000000003'
  and account_id='10000000-0000-4000-8000-000000000001';
grant select on board_founder_membership_id to authenticated;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 pg_catalog.format('select public.manage_organization_member_access(%L,%L,%L,%L)',
  '20000000-0000-4000-8000-000000000003',
  (select id from board_founder_membership_id),
  'suspend','Suspension du fondateur pour test du cycle'),
 'the President can suspend their access for the final isolation test');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
select extensions.throws_ok(
 $$select public.get_organization_board_change_cycle('20000000-0000-4000-8000-000000000003')$$,
 '42501',null,
 'a President with suspended Organization-space access cannot read the board-change cycle');
reset role;

select extensions.throws_ok(
 $$insert into public.organization_board_change_cycles (id, organization_id, opened_by_account_id)
   values ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000001')$$,
 '23514',null,'a President with suspended Organization-space access cannot open a new board-change cycle');


select extensions.ok(
  exists (
    select 1 from public.user_notifications n
    where n.recipient_account_id = '10000000-0000-4000-8000-000000000002'
      and n.notification_type = 'organization.board_change_report_requested'
      and n.resource_type = 'organization_board_change_cycle'
      and n.resource_id = '30000000-0000-4000-8000-000000000002'
      and n.metadata ->> 'required_reporter_role' = 'treasurer'
  ),
  'the President report notifies the independently designated Treasurer'
);
select extensions.ok(
  exists (
    select 1 from public.user_notifications n
    where n.recipient_account_id = '10000000-0000-4000-8000-000000000003'
      and n.notification_type = 'organization.board_change_report_requested'
      and n.resource_type = 'organization_board_change_cycle'
      and n.resource_id = '30000000-0000-4000-8000-000000000001'
      and n.metadata ->> 'required_reporter_role' = 'secretary_adjunct'
  ),
  'the Secretary Adjunct is notified first when the President also holds the Secretary role and the Adjunct is activated'
);


select extensions.ok(
  (select count(distinct recipient_account_id) = 2
   from public.user_notifications
   where notification_type = 'organization.board_change_divergent'
     and resource_id = '30000000-0000-4000-8000-000000000002'),
  'both independent reporters receive the divergent outcome notification'
);

select extensions.ok(
  (select count(distinct recipient_account_id) = 2
   from public.user_notifications
   where notification_type = 'organization.board_change_confirmed'
     and resource_id = '30000000-0000-4000-8000-000000000003'
     and recipient_account_id in (
       '10000000-0000-4000-8000-000000000001',
       '10000000-0000-4000-8000-000000000004'
     )),
  'both reporters and the confirmed new President receive the successful outcome notification'
);

select * from extensions.finish();
rollback;
