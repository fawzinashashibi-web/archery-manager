begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(26);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values
 ('69700000-0000-4000-8000-000000000001','authenticated','authenticated','course-copy-owner@example.test','x',now(),'{}','{}',now(),now()),
 ('69700000-0000-4000-8000-000000000002','authenticated','authenticated','course-copy-other@example.test','x',now(),'{}','{}',now(),now());

select extensions.ok(
 pg_catalog.to_regprocedure('public.duplicate_my_archer_training_course(uuid,text)') is not null,
 'the safe course duplication operation exists'
);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.duplicate_my_archer_training_course(uuid,text)','EXECUTE'),
 'authenticated owners can duplicate their courses'
);
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.duplicate_my_archer_training_course(uuid,text)','EXECUTE'),
 'anonymous visitors cannot duplicate courses'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','69700000-0000-4000-8000-000000000001',true);
create temporary table copy_session(id uuid);
grant select,insert on copy_session to authenticated;
insert into copy_session
select public.save_my_archer_training_session(date '2026-12-27','Séance à dupliquer','Terrain',90,'',null);

select public.add_my_archer_training_visitor((select id from copy_session),'Camille','Archer');

create temporary table original_course(id uuid);
grant select,insert on original_course to authenticated;
create temporary table original_snapshot(payload jsonb);
grant select,insert on original_snapshot to authenticated;
insert into original_snapshot
select pg_catalog.jsonb_build_object(
 'id','69700000-0000-4000-8000-000000000010',
 'activityId',(select id::text from copy_session),
 'courseId','69700000-0000-4000-8000-000000000011',
 'capturedAt','2026-12-27T08:00:00Z','createdAt','2026-12-27T08:00:00Z',
 'course',pg_catalog.jsonb_build_object(
  'id','69700000-0000-4000-8000-000000000011',
  'activityId',(select id::text from copy_session),
  'name','Parcours original','order',1,'targetMode','fixed','targetCount',1,'shootingFormatId','format-copy','scoringCategoryId','category-copy'
 ),
 'rulesetSnapshot',pg_catalog.jsonb_build_object(
  'id','69700000-0000-4000-8000-000000000012',
  'courseId','69700000-0000-4000-8000-000000000011',
  'rulesetId','rules-copy','rulesetName','Amical','rulesetVersion','1',
  'capturedAt','2026-12-27T08:00:00Z','createdAt','2026-12-27T08:00:00Z',
  'configuration',pg_catalog.jsonb_build_object(
   'categories',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','category-copy')),
   'shootingFormats',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','format-copy','arrowsPerShootingUnit',1)),
   'targetTypes',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','type-3d')),
   'targetZones','[]'::jsonb
  )
 ),
 'targets',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
  'target',pg_catalog.jsonb_build_object(
   'id','69700000-0000-4000-8000-000000000013',
   'activityId',(select id::text from copy_session),
   'courseId','69700000-0000-4000-8000-000000000011',
   'number','1','kind','composite','compositeType','herd'
  ),
  'components',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('component',pg_catalog.jsonb_build_object('id','69700000-0000-4000-8000-000000000015','activityTargetId','69700000-0000-4000-8000-000000000013','order',1,'targetTypeId','type-3d'))),
  'positions',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','69700000-0000-4000-8000-000000000016','activityTargetId','69700000-0000-4000-8000-000000000013','order',1,'code','A')),
  'componentPositions',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','69700000-0000-4000-8000-000000000017','targetComponentId','69700000-0000-4000-8000-000000000015','targetPositionId','69700000-0000-4000-8000-000000000016','order',1)),
  'shootingConfigurations',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
   'configuration',pg_catalog.jsonb_build_object(
    'id','69700000-0000-4000-8000-000000000014',
    'activityTargetId','69700000-0000-4000-8000-000000000013',
    'shootingFormatId','format-copy'
   )
  ))
 ))
);
-- Simulate a stale trailing target row: the declared fixed count remains one.
update original_snapshot
set payload=pg_catalog.jsonb_set(
 payload,
 '{targets}',
 (payload->'targets') || pg_catalog.jsonb_set(
  (payload->'targets'->0),
  '{target,id}',
 pg_catalog.to_jsonb('69700000-0000-4000-8000-000000000018'::text)
 )
);

insert into original_course
select public.save_my_archer_training_course(
 (select id from copy_session),1,'Parcours original',(select payload from original_snapshot)
);

create temporary table original_scorecard(id uuid);
grant select,insert on original_scorecard to authenticated;
insert into original_scorecard
select (public.get_my_archer_training_participant_scorecards((select id from copy_session))->0->>'id')::uuid;

reset role;
insert into public.archer_training_participant_scorecard_shots(
 scorecard_id,target_number,target_id,shot_number,result,is_spot
)
select (select id from original_scorecard),1,'69700000-0000-4000-8000-000000000013',1,'miss',false;

set local role authenticated;
select set_config('request.jwt.claim.sub','69700000-0000-4000-8000-000000000001',true);
create temporary table copied_course(id uuid);
grant select,insert on copied_course to authenticated;
insert into copied_course
select public.duplicate_my_archer_training_course((select id from original_course),null);

select extensions.is(
 pg_catalog.jsonb_array_length(public.get_my_archer_training_courses((select id from copy_session))),
 2,'duplication creates a second independent course'
);
select extensions.is(
 (select item->'configuration_snapshot' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from original_course)),
 (select payload from original_snapshot),'the original frozen course snapshot remains byte-for-byte unchanged'
);
select extensions.ok(
 (select item->'configuration_snapshot'->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course))
 <> '69700000-0000-4000-8000-000000000010',
 'the copied snapshot receives a new identity'
);
select extensions.is(
 (select item->'configuration_snapshot'->'course'->>'name' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 'Parcours original (copie)','the copy receives its own course name'
);
select extensions.is(
 (select item->'configuration_snapshot'->'course'->>'order' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 '2','the copy is placed after existing courses'
);
select extensions.is(
 pg_catalog.jsonb_array_length((select item->'configuration_snapshot'->'targets' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course))),
 1,'a fixed-count duplicate contains exactly the declared number of targets'
);
select extensions.is(
 (select item->'configuration_snapshot'->'course'->>'targetCount' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 '1','the copied course retains its declared fixed target count'
);
select extensions.is(
 (select item->'configuration_snapshot'->'targets'->0->'target'->>'courseId' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 (select item->'configuration_snapshot'->'course'->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 'copied targets reference the copied course'
);
select extensions.ok(
 (select item->'configuration_snapshot'->'targets'->0->'target'->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course))
 <> '69700000-0000-4000-8000-000000000013',
 'the copied target receives a new identity'
);
select extensions.ok(
 (select item->'configuration_snapshot'->'targets'->0->'components'->0->'component'->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course))
 <> '69700000-0000-4000-8000-000000000015',
 'the copied physical component receives a new identity'
);
select extensions.ok(
 (select item->'configuration_snapshot'->'targets'->0->'positions'->0->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course))
 <> '69700000-0000-4000-8000-000000000016',
 'the copied scoring position receives a new identity'
);
select extensions.ok(
 (select item->'configuration_snapshot'->'targets'->0->'componentPositions'->0->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course))
 <> '69700000-0000-4000-8000-000000000017',
 'the copied component-position relation receives a new identity'
);
select extensions.is(
 (select item->'configuration_snapshot'->'targets'->0->'componentPositions'->0->>'targetComponentId' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 (select item->'configuration_snapshot'->'targets'->0->'components'->0->'component'->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 'the copied component-position relation points to the copied component'
);
select extensions.is(
 (select item->'configuration_snapshot'->'targets'->0->'componentPositions'->0->>'targetPositionId' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 (select item->'configuration_snapshot'->'targets'->0->'positions'->0->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 'the copied component-position relation points to the copied scoring position'
);
select extensions.ok(
 (select item->'configuration_snapshot'->'targets'->0->'shootingConfigurations'->0->'configuration'->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course))
 <> '69700000-0000-4000-8000-000000000014',
 'the copied target shooting configuration receives a new identity'
);
select extensions.is(
 (select item->'configuration_snapshot'->'targets'->0->'shootingConfigurations'->0->'configuration'->>'activityTargetId' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 (select item->'configuration_snapshot'->'targets'->0->'target'->>'id' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from copied_course)),
 'the copied shooting configuration points to the copied target'
);
select extensions.is(
 (select count(*)::integer from pg_catalog.jsonb_array_elements(public.get_my_archer_training_participant_scorecards((select id from copy_session))) sc where sc->>'course_id'=(select id::text from copied_course)),
 1,'a separate new participant score sheet is created for the copied course'
);
select extensions.is(
 pg_catalog.jsonb_array_length(public.get_my_archer_training_participant_scorecard_shots((select id from original_scorecard))),
 1,'the original score sheet keeps its previously recorded arrow mark'
);
select extensions.is(
 (select pg_catalog.jsonb_array_length(public.get_my_archer_training_participant_scorecard_shots((sc->>'id')::uuid)) from pg_catalog.jsonb_array_elements(public.get_my_archer_training_participant_scorecards((select id from copy_session))) sc where sc->>'course_id'=(select id::text from copied_course)),
 0,'the new score sheet starts without copied arrow marks'
);

select public.set_my_archer_training_mode((select id from copy_session),'collective');
create temporary table collective_copy(id uuid);
grant select,insert on collective_copy to authenticated;
insert into collective_copy
select public.duplicate_my_archer_training_course((select id from original_course),'Copie collective');

select extensions.is(
 pg_catalog.jsonb_array_length(public.get_my_archer_training_courses((select id from copy_session))),
 3,'collective sessions can duplicate a course as another shared programme course'
);
select extensions.is(
 (select item->'configuration_snapshot'->'course'->>'name' from pg_catalog.jsonb_array_elements(public.get_my_archer_training_courses((select id from copy_session))) item where item->>'id'=(select id::text from collective_copy)),
 'Copie collective','collective course duplication keeps its requested independent name'
);
select extensions.throws_ok(
 $$select public.duplicate_my_archer_training_course((select id from original_course),'   ')$$,
 '22023',null,'an explicitly empty copy name is rejected'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69700000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select public.duplicate_my_archer_training_course((select id from original_course),null)$$,
 '42501',null,'another account cannot duplicate a foreign course'
);
reset role;
select * from extensions.finish();
rollback;
