begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(11);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69100000-0000-4000-8000-000000000001','authenticated','authenticated','journal-score-one@example.test','x',now(),'{}','{}',now(),now()),
('69100000-0000-4000-8000-000000000002','authenticated','authenticated','journal-score-two@example.test','x',now(),'{}','{}',now(),now());
set local role authenticated;
select set_config('request.jwt.claim.sub','69100000-0000-4000-8000-000000000001',true);
create temporary table score_session(id uuid);
grant select,insert on score_session to authenticated;
select extensions.lives_ok(
 $$insert into score_session select public.save_my_archer_training_session(date '2026-12-22','Séance avec score','Parcours',100,'',null)$$,
 'owner creates session before entering its score'
);
select extensions.lives_ok(
 $$select public.save_my_archer_training_result((select id from score_session),428,12,20,60)$$,
 'owner saves a personal training score summary'
);
select extensions.is(
 public.get_my_archer_training_sessions()->0->>'score_total','428',
 'owner can read saved score total'
);
select extensions.is(
 public.get_my_archer_training_sessions()->0->>'spot_count','12',
 'owner can read saved spot count'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_result((select id from score_session),100,12,20,5)$$,
 '22023',null,'score summary rejects more spots than arrows'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69100000-0000-4000-8000-000000000002',true);
select extensions.is(jsonb_array_length(public.get_my_archer_training_sessions()),0,'another account cannot read the score summary');
select extensions.throws_ok(
 $$select public.save_my_archer_training_result('69100000-0000-4000-8000-000000000099',50,1,1,1)$$,
 '42501',null,'another account cannot update a session score'
);
select extensions.throws_ok(
 $$select count(*) from public.archer_training_sessions$$,
 '42501',null,'authenticated users cannot read score fields directly from the private table'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69100000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 $$select public.save_my_archer_training_result((select id from score_session),null,null,null,null)$$,
 'owner can clear a previously saved score summary'
);
select extensions.is(
 public.get_my_archer_training_sessions()->0->>'score_total',null,
 'cleared score is returned as null'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_result((select id from score_session),null,2,null,null)$$,
 '22023',null,'result details cannot exist without a score total'
);
reset role;
select * from extensions.finish();
rollback;
