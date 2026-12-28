begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(6);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69700000-0000-4000-8000-000000000001','authenticated','authenticated','individual-equipment-owner@example.test','x',now(),'{}','{}',now(),now()),
('69700000-0000-4000-8000-000000000002','authenticated','authenticated','individual-equipment-other@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','69700000-0000-4000-8000-000000000001',true);
create temporary table equipment_session(id uuid);
grant select,insert on equipment_session to authenticated;
insert into equipment_session select public.save_my_archer_training_session(date '2026-12-28','Entraînement individuel','Terrain',60,'',null);

select public.save_my_archer_training_course((select id from equipment_session),1,'Parcours test',
'{"id":"individual-equipment-snap","activityId":"individual-equipment-activity","courseId":"individual-equipment-course","capturedAt":"2026-12-28T08:00:00Z","createdAt":"2026-12-28T08:00:00Z","course":{"id":"individual-equipment-course","activityId":"individual-equipment-activity","name":"Parcours test","order":1,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"individual-equipment-course","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-28T08:00:00Z","createdAt":"2026-12-28T08:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1"}]}},"targets":[{"target":{"id":"69700000-0000-4000-8000-000000000011","number":"1","kind":"simple"}}]}'::jsonb);

create temporary table equipment_course(id uuid);
grant select,insert on equipment_course to authenticated;
insert into equipment_course select (item.value->>'id')::uuid
from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from equipment_session))) item(value);

select extensions.is(
 (select item.value->>'bow_type' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from equipment_session))) item(value) limit 1),
 null,'new individual scorecard has no default bow type'
);
select extensions.is(
 public.set_my_archer_training_course_equipment((select id from equipment_course),'compound',false) is not null,
 true,'marker can confirm compound without a sight'
);
select extensions.is(
 (select item.value->>'bow_type' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from equipment_session))) item(value) limit 1),
 'compound','bow type is saved on the individual course scorecard'
);
select extensions.is(
 (select (item.value->>'sight_used')::boolean from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from equipment_session))) item(value) limit 1),
 false,'sight usage is saved independently'
);
select extensions.throws_ok(
 $$select public.set_my_archer_training_course_equipment((select id from equipment_course),'crossbow',false)$$,
 '22023',null,'unsupported bow types are rejected'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69700000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select public.set_my_archer_training_course_equipment((select id from equipment_course),'recurve',true)$$,
 '42501',null,'another account cannot change an individual training scorecard'
);
reset role;
select * from extensions.finish();
rollback;
