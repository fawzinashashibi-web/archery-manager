begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(6);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69200000-0000-4000-8000-000000000001','authenticated','authenticated','scorecard-one@example.test','x',now(),'{}','{}',now(),now()),
('69200000-0000-4000-8000-000000000002','authenticated','authenticated','scorecard-two@example.test','x',now(),'{}','{}',now(),now());
set local role authenticated;
select set_config('request.jwt.claim.sub','69200000-0000-4000-8000-000000000001',true);
create temporary table scorecard_session(id uuid);
grant select,insert on scorecard_session to authenticated;
insert into scorecard_session select public.save_my_archer_training_session(date '2026-12-23','Séance feuille','Parcours',60,'',null);
select extensions.ok(
 not pg_catalog.has_function_privilege('authenticated','public.save_my_archer_training_scorecard_shot(uuid,integer,integer,text,text,integer,boolean)','EXECUTE'),
 'legacy manual-points RPC is no longer executable'
);
select extensions.is(
 jsonb_array_length(public.get_my_archer_training_scorecard((select id from scorecard_session))),0,
 'new impact scorecard starts empty'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69200000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select public.get_my_archer_training_scorecard('69200000-0000-4000-8000-000000000099')$$,
 '42501',null,'another account cannot read a different session scorecard'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_arrow('69200000-0000-4000-8000-000000000099',1,'69200000-0000-4000-8000-000000000010',null,null,1,'miss',null,null,false)$$,
 '42501',null,'another account cannot add impacts to a foreign session'
);
select extensions.throws_ok(
 $$select count(*) from public.archer_training_scorecard_shots$$,
 '42501',null,'direct table access is denied'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69200000-0000-4000-8000-000000000001',true);
select extensions.throws_ok(
 $$select public.save_my_archer_training_arrow((select id from scorecard_session),1,'69200000-0000-4000-8000-000000000010',null,null,1,'miss',null,null,false)$$,
 '22023',null,'impact cannot be saved without a matching frozen course target'
);
reset role;
select * from extensions.finish();
rollback;
