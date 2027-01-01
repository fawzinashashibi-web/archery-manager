-- pgTAP checks for private completed-training scorecard sharing.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(10);

select extensions.ok(
  exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='archer_training_scorecard_share_offers'
      and c.relrowsecurity and c.relforcerowsecurity),
  'share offers are protected by forced row-level security'
);

select extensions.ok(
  exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relname='archer_activity_scorecard_copies'
      and c.relrowsecurity and c.relforcerowsecurity),
  'personal activity copies are protected by forced row-level security'
);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.offer_my_archer_training_participant_scorecard(uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.accept_my_archer_training_scorecard_share_offer(uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.get_my_archer_training_scorecard_share_offer(uuid)','EXECUTE'),
  'authenticated users can use the controlled share workflow'
);

select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.offer_my_archer_training_participant_scorecard(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.accept_my_archer_training_scorecard_share_offer(uuid)','EXECUTE'),
  'anonymous users cannot create or accept scorecard shares'
);

select extensions.ok(
  exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='offer_my_archer_training_participant_scorecard' and p.prosecdef)
  and exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='accept_my_archer_training_scorecard_share_offer' and p.prosecdef),
  'share creation and acceptance use security-definer RPCs'
);

select extensions.ok(
  exists(select 1 from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid=c.conrelid
    join pg_catalog.pg_namespace n on n.oid=t.relnamespace
    where n.nspname='public' and t.relname='archer_training_scorecard_share_offers'
      and c.conname='archer_training_scorecard_share_offer_unique'),
  'one share offer exists per scorecard and intended Archer'
);

select extensions.ok(
  exists(select 1 from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid=c.conrelid
    join pg_catalog.pg_namespace n on n.oid=t.relnamespace
    where n.nspname='public' and t.relname='archer_activity_scorecard_copies'
      and c.conname='archer_activity_scorecard_copies_source_offer_id_key'),
  'the recipient can create only one personal copy from each offer'
);

select extensions.ok(
  exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='get_my_archer_activity_scorecard_copies')
  and exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='get_my_archer_activity_scorecard_copy'),
  'the recipient has separate RPCs to list and open personal copies'
);

select extensions.ok(
  exists(select 1 from pg_catalog.pg_constraint c
    join pg_catalog.pg_class t on t.oid=c.conrelid
    join pg_catalog.pg_namespace n on n.oid=t.relnamespace
    where n.nspname='public' and t.relname='archer_training_scorecard_share_offers'
      and c.contype='c' and pg_catalog.pg_get_constraintdef(c.oid) like '%pending%accepted%declined%'),
  'share lifecycle is limited to pending, accepted or declined'
);

select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.delete_my_archer_activity_scorecard_copy(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.delete_my_archer_activity_scorecard_copy(uuid)','EXECUTE'),
  'an Archer can delete only their own shared activity copy through the scoped RPC'
);

select * from extensions.finish();
rollback;
