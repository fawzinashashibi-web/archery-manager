begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(17);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69300000-0000-4000-8000-000000000001','authenticated','authenticated','course-one@example.test','x',now(),'{}','{}',now(),now()),
('69300000-0000-4000-8000-000000000002','authenticated','authenticated','course-two@example.test','x',now(),'{}','{}',now(),now());
set local role authenticated;
select set_config('request.jwt.claim.sub','69300000-0000-4000-8000-000000000001',true);
create temporary table course_session(id uuid);
grant select,insert on course_session to authenticated;
insert into course_session select public.save_my_archer_training_session(date '2026-12-27','Séance avec parcours','Terrain',90,'',null);
create temporary table course_row(id uuid);
grant select,insert on course_row to authenticated;
create temporary table course_row_two(id uuid);
grant select,insert on course_row_two to authenticated;
select extensions.lives_ok(
 $$insert into course_row select public.save_my_archer_training_course((select id from course_session),1,'Parcours matin','{"id":"snap-1","activityId":"activity-1","courseId":"course-1","capturedAt":"2026-12-27T08:00:00Z","createdAt":"2026-12-27T08:00:00Z","course":{"id":"course-1","activityId":"activity-1","name":"Parcours matin","order":1,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"course-1","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-27T08:00:00Z","createdAt":"2026-12-27T08:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1"}]}},"targets":[{"target":{"id":"target-1","number":"1","kind":"simple"}}]}'::jsonb)$$,
 'owner stores a V1-shaped immutable course snapshot'
);
select extensions.lives_ok(
 $$insert into course_row_two select public.save_my_archer_training_course((select id from course_session),2,'Parcours après-midi','{"id":"snap-2","activityId":"activity-1","courseId":"course-2","capturedAt":"2026-12-27T09:00:00Z","createdAt":"2026-12-27T09:00:00Z","course":{"id":"course-2","activityId":"activity-1","name":"Parcours après-midi","order":2,"shootingFormatId":"format-2","scoringCategoryId":"cat-2"},"rulesetSnapshot":{"id":"rules-2","courseId":"course-2","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-27T09:00:00Z","createdAt":"2026-12-27T09:00:00Z","configuration":{"categories":[{"id":"cat-2"}],"shootingFormats":[{"id":"format-2"}]}},"targets":[{"target":{"id":"target-2","number":"1","kind":"simple"}}]}'::jsonb)$,$$$,
 'owner stores a second independent course snapshot'
);
select extensions.is(jsonb_array_length(public.get_my_archer_training_courses((select id from course_session))),1,'owner reads their own course');
select extensions.is(public.get_my_archer_training_courses((select id from course_session))->0->>'course_name','Parcours matin','course name is returned');
select extensions.lives_ok(
 $$select public.rename_my_archer_training_course((select id from course_row),'Parcours du soir')$,$$$,
 'owner can rename course metadata'
);
select extensions.is(
 public.get_my_archer_training_courses((select id from course_session))->0->>'course_name',
 'Parcours du soir','renamed course label is returned'
);
select extensions.is(
 public.get_my_archer_training_courses((select id from course_session))->0->'configuration_snapshot'->'course'->>'name',
 'Parcours matin','renaming leaves the frozen course snapshot unchanged'
);
select extensions.is(
 $$public.reorder_my_archer_training_courses((select id from course_session),array[(select id from course_row_two),(select id from course_row)]),$$$,
 2,'owner can swap the complete two-course order'
);
select extensions.is(
 public.get_my_archer_training_courses((select id from course_session))->0->>'course_name',
 'Parcours après-midi','the second course moves to the first position'
);
select extensions.is(
 public.get_my_archer_training_courses((select id from course_session))->1->>'course_name',
 'Parcours du soir','the first course moves to the second position'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_course((select id from course_session),2,'Invalide','{}'::jsonb)$$,
 '22023',null,'invalid snapshot cannot be stored'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_course((select id from course_session),1,'Doublon','{"id":"snap-1","activityId":"activity-1","courseId":"course-1","capturedAt":"2026-12-27T08:00:00Z","createdAt":"2026-12-27T08:00:00Z","course":{"id":"course-1","activityId":"activity-1","name":"Parcours matin","order":1,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"course-1","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-27T08:00:00Z","createdAt":"2026-12-27T08:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1"}]}},"targets":[{"target":{"id":"target-1","number":"1","kind":"simple"}}]}'::jsonb)$$,
 '23505',null,'existing course order cannot be overwritten'
);
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69300000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select public.rename_my_archer_training_course((select id from course_row),'Tentative étrangère')$$,
 '42501',null,'another account cannot rename a foreign course'
);
select extensions.throws_ok(
 $$select public.reorder_my_archer_training_courses((select id from course_session),array[(select id from course_row)])$,$$$,
 '42501',null,'another account cannot reorder a foreign session'
);
select extensions.throws_ok(
 $$select public.get_my_archer_training_courses('69300000-0000-4000-8000-000000000099')$$,
 '42501',null,'another account cannot read a foreign session course'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_course('69300000-0000-4000-8000-000000000099',1,'Intrusion','{"id":"snap-1","activityId":"activity-1","courseId":"course-1","capturedAt":"2026-12-27T08:00:00Z","createdAt":"2026-12-27T08:00:00Z","course":{"id":"course-1","activityId":"activity-1","name":"Parcours matin","order":1,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"course-1","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-27T08:00:00Z","createdAt":"2026-12-27T08:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1"}]}},"targets":[{"target":{"id":"target-1","number":"1","kind":"simple"}}]}'::jsonb)$$,
 '42501',null,'another account cannot write to a foreign session'
);
select extensions.throws_ok($$select count(*) from public.archer_training_courses$$,'42501',null,'direct table access is denied');
reset role;
select * from extensions.finish();
rollback;
