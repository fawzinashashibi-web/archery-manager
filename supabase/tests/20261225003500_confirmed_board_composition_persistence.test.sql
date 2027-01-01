begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(4);
select extensions.ok(exists(select 1 from pg_catalog.pg_constraint c where c.conrelid='public.organization_board_change_cycles'::regclass and c.conname='organization_board_change_cycles_confirmed_composition_domain_check'),'confirmed board snapshots must satisfy the statutory composition domain');
select extensions.ok(exists(select 1 from pg_catalog.pg_trigger t where t.tgrelid='public.organization_board_change_cycles'::regclass and t.tgname='organization_board_change_cycles_validate_statutory_holders' and not t.tgisinternal),'confirmed statutory holders are checked against active organization membership');
select extensions.ok(exists(select 1 from pg_catalog.pg_trigger t where t.tgrelid='public.organization_board_change_cycles'::regclass and t.tgname='organization_board_change_cycles_persist_statutory_composition' and not t.tgisinternal),'a confirmed double report persists the canonical statutory composition');
select extensions.ok(pg_catalog.obj_description((select t.oid from pg_catalog.pg_trigger t where t.tgrelid='public.organization_board_change_cycles'::regclass and t.tgname='organization_board_change_cycles_persist_statutory_composition'),'pg_trigger') like '%does not change Archery Manager application responsibility assignments%','statutory composition persistence is separate from application permissions');
select * from extensions.finish();
rollback;