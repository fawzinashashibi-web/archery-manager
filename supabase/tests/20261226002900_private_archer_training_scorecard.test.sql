begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(11);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69200000-0000-4000-8000-000000000001','authenticated','authenticated','scorecard-one@example.test','x',now(),'{}','{}',now(),now()),
('69200000-0000-4000-8000-000000000002','authenticated','authenticated','scorecard-two@example.test','x',now(),'{}','{}',now(),now());
set local role authenticated;
select set_config('request.jwt.claim.sub','69200000-0000-4000-8000-000000000001',true);
create temporary table scorecard_session(id uuid);
grant select,insert on scorecard_session to authenticated;
insert into scorecard_session select public.save_my_archer_training_session(date '2026-12-23','Séance feuille','Parcours',60,'',null);
select extensions.lives_ok(
 $$select public.save_my_archer_training_scorecard_shot((select id from scorecard_session),1,1,'hit','KILL',20,true)$$,
 'owner records first arrow'
);
select extensions.lives_ok(
 $$select public.save_my_archer_training_scorecard_shot((select id from scorecard_session),1,2,'miss',null,0,false)$$,
 'owner records a miss'
);
select extensions.is(
 public.get_my_archer_training_sessions()->0->>'score_total','20',
 'session total is recalculated from arrow marks'
);
select extensions.is(
 public.get_my_archer_training_sessions()->0->>'arrows_shot','2',
 'shot count excludes explicitly unshot arrows'
);
select extensions.is(
 jsonb_array_length(public.get_my_archer_training_scorecard((select id from scorecard_session))),2,
 'owner reads both arrow marks'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_scorecard_shot((select id from scorecard_session),1,3,'miss','WOUND',0,false)$$,
 '22023',null,'miss cannot carry a hit zone'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69200000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select public.get_my_archer_training_scorecard('69200000-0000-4000-8000-000000000099')$$,
 '42501',null,'another account cannot read a different session scorecard'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_scorecard_shot('69200000-0000-4000-8000-000000000099',1,1,'hit','KILL',20,false)$$,
 '42501',null,'another account cannot add marks to a foreign session'
);
select extensions.throws_ok(
 $$select count(*) from public.archer_training_scorecard_shots$$,
 '42501',null,'direct table access is denied'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69200000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 $$select public.delete_my_archer_training_scorecard_shot((select (public.get_my_archer_training_scorecard((select id from scorecard_session))->0->>'id')::uuid))$$,
 'owner deletes one arrow mark'
);
select extensions.is(
 public.get_my_archer_training_sessions()->0->>'score_total','0',
 'session summary refreshes after deleting a mark'
);
reset role;
select * from extensions.finish();
rollback;
