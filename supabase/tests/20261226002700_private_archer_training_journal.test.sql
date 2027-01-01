begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(10);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69000000-0000-4000-8000-000000000001','authenticated','authenticated','journal-one@example.test','x',now(),'{}','{}',now(),now()),
('69000000-0000-4000-8000-000000000002','authenticated','authenticated','journal-two@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','69000000-0000-4000-8000-000000000001',true);
create temporary table journal_created(id uuid);
grant select,insert on journal_created to authenticated;
select extensions.lives_ok(
 $$insert into journal_created select public.save_my_archer_training_session(date '2026-12-20','Séance parcours','Terrain club',90,'Travail de régularité',null)$$,
 'an active Archer can create a private training session'
);
select extensions.is(jsonb_array_length(public.get_my_archer_training_sessions()),1,'the owner can list its personal training sessions');
select extensions.is(public.get_my_archer_training_sessions()->0->>'title','Séance parcours','the owner receives its session details');
select extensions.lives_ok(
 $$select public.save_my_archer_training_session_with_schedule(date '2026-12-20','Séance planifiée','Terrain club',null,'', (select id from journal_created), timestamp '2026-12-20 09:00', timestamp '2026-12-20 12:30')$$,
 'the owner can store planned start and end separately from the actual closure'
);
select extensions.is(public.get_my_archer_training_sessions()->0->>'planned_end_at','2026-12-20T12:30:00','the journal returns the planned end timestamp');
select extensions.lives_ok(
 $$select public.save_my_archer_training_session(date '2026-12-21','Séance corrigée','Terrain extérieur',75,'Notes modifiées',(select id from journal_created))$$,
 'the owner can update its own training session'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69000000-0000-4000-8000-000000000002',true);
select extensions.is(jsonb_array_length(public.get_my_archer_training_sessions()),0,'a second account cannot see the first account training sessions');
select extensions.throws_ok($$select count(*) from public.archer_training_sessions$$,'42501',null,'authenticated users cannot read the private table directly');
select extensions.throws_ok($$select public.save_my_archer_training_session(date '2026-12-20','X','',0,'',null)$$,'22023',null,'invalid session data is rejected');
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69000000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 $$select public.delete_my_archer_training_session((select id from journal_created))$$,
 'the owner can delete its own training session'
);
reset role;
select * from extensions.finish();
rollback;
