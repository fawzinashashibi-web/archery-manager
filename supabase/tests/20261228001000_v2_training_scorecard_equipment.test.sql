begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(7);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69600000-0000-4000-8000-000000000001','authenticated','authenticated','training-equipment-owner@example.test','x',now(),'{}','{}',now(),now()),
('69600000-0000-4000-8000-000000000002','authenticated','authenticated','training-equipment-other@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','69600000-0000-4000-8000-000000000001',true);
create temporary table equipment_session(id uuid);
grant select,insert on equipment_session to authenticated;
insert into equipment_session select public.save_my_archer_training_session(date '2026-12-28','Entraînement équipement','Terrain',60,'',null);

select public.save_my_archer_training_course((select id from equipment_session),1,'Parcours test',
'{"id":"equipment-snap","activityId":"equipment-activity","courseId":"equipment-course","capturedAt":"2026-12-28T08:00:00Z","createdAt":"2026-12-28T08:00:00Z","course":{"id":"equipment-course","activityId":"equipment-activity","name":"Parcours test","order":1,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"equipment-course","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-28T08:00:00Z","createdAt":"2026-12-28T08:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1"}]}},"targets":[{"target":{"id":"69600000-0000-4000-8000-000000000011","number":"1","kind":"simple"}}]}'::jsonb);

select public.add_my_archer_training_visitor((select id from equipment_session),'Alex','Visiteur');
create temporary table equipment_scorecard(id uuid);
grant select,insert on equipment_scorecard to authenticated;
insert into equipment_scorecard
select (item.value->>'id')::uuid
from pg_catalog.jsonb_array_elements(public.get_my_archer_training_participant_scorecards((select id from equipment_session))) item(value);

select extensions.is(
 (select item.value->>'bow_type' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_participant_scorecards((select id from equipment_session))) item(value) limit 1),
 null,
 'new training scorecard has no default bow type'
);
select extensions.is(
 public.set_my_archer_training_participant_scorecard_equipment((select id from equipment_scorecard),'compound',true) is not null,
 true,
 'marker can confirm compound bow with a sight'
);
select extensions.is(
 (select item.value->>'bow_type' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_participant_scorecards((select id from equipment_session))) item(value) limit 1),
 'compound',
 'confirmed bow type is returned on the scorecard'
);
select extensions.is(
 (select (item.value->>'sight_used')::boolean from pg_catalog.jsonb_array_elements(public.get_my_archer_training_participant_scorecards((select id from equipment_session))) item(value) limit 1),
 true,
 'confirmed sight usage is returned on the scorecard'
);
select extensions.throws_ok(
 $$select public.set_my_archer_training_participant_scorecard_equipment((select id from equipment_scorecard),'crossbow',false)$$,
 '22023',null,
 'unsupported bow types are rejected'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69600000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select public.set_my_archer_training_participant_scorecard_equipment((select id from equipment_scorecard),'recurve',false)$$,
 '42501',null,
 'another account cannot change a training scorecard equipment snapshot'
);
select extensions.throws_ok(
 $$select count(*) from public.archer_training_participant_scorecards$$,
 '42501',null,
 'authenticated users cannot read scorecard rows directly'
);
reset role;

select * from extensions.finish();
rollback;
