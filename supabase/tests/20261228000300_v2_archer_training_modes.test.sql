begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69400000-0000-4000-8000-000000000001','authenticated','authenticated','training-mode-one@example.test','x',now(),'{}','{}',now(),now()),
('69400000-0000-4000-8000-000000000002','authenticated','authenticated','training-mode-two@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','69400000-0000-4000-8000-000000000001',true);
create temporary table mode_session(id uuid);
grant select,insert on mode_session to authenticated;
select extensions.lives_ok(
 $$insert into mode_session select public.save_my_archer_training_session(date '2026-12-28','Séance collective','Terrain',90,'',null)$$,
 'an Archer can create a personal session'
);
select extensions.lives_ok(
 $$select public.set_my_archer_training_mode((select id from mode_session),'collective')$$,
 'the owner can mark the session as collective'
);
create temporary table mode_course_one(id uuid);
grant select,insert on mode_course_one to authenticated;
select extensions.lives_ok(
 $$insert into mode_course_one select public.save_my_archer_training_course((select id from mode_session),1,'Parcours commun','{"id":"mode-snap-1","activityId":"mode-activity","courseId":"mode-course-1","capturedAt":"2026-12-28T08:00:00Z","createdAt":"2026-12-28T08:00:00Z","course":{"id":"mode-course-1","activityId":"mode-activity","name":"Parcours commun","order":1,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"mode-course-1","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-28T08:00:00Z","createdAt":"2026-12-28T08:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1"}]}},"targets":[{"target":{"id":"target-1","number":"1","kind":"simple"}}]}'::jsonb)$$,
 'a collective session can store its one common course'
);
select extensions.throws_ok(
 $$select public.save_my_archer_training_course((select id from mode_session),2,'Deuxième parcours','{"id":"mode-snap-2","activityId":"mode-activity","courseId":"mode-course-2","capturedAt":"2026-12-28T09:00:00Z","createdAt":"2026-12-28T09:00:00Z","course":{"id":"mode-course-2","activityId":"mode-activity","name":"Deuxième parcours","order":2,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"mode-course-2","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-28T09:00:00Z","createdAt":"2026-12-28T09:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1"}]}},"targets":[{"target":{"id":"target-2","number":"1","kind":"simple"}}]}'::jsonb)$$,
 '23514',null,'a second course is rejected for a collective session'
);
select extensions.lives_ok(
 $$select public.set_my_archer_training_mode((select id from mode_session),'individual')$$,
 'the owner can switch the session back to individual mode'
);
create temporary table mode_course_two(id uuid);
grant select,insert on mode_course_two to authenticated;
select extensions.lives_ok(
 $$insert into mode_course_two select public.save_my_archer_training_course((select id from mode_session),2,'Deuxième parcours','{"id":"mode-snap-2","activityId":"mode-activity","courseId":"mode-course-2","capturedAt":"2026-12-28T09:00:00Z","createdAt":"2026-12-28T09:00:00Z","course":{"id":"mode-course-2","activityId":"mode-activity","name":"Deuxième parcours","order":2,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"mode-course-2","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-28T09:00:00Z","createdAt":"2026-12-28T09:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1"}]}},"targets":[{"target":{"id":"target-2","number":"1","kind":"simple"}}]}'::jsonb)$$,
 'the individual session can contain a second course'
);
select extensions.throws_ok(
 $$select public.set_my_archer_training_mode((select id from mode_session),'collective')$$,
 '23514',null,'a session with multiple courses cannot become collective'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub','69400000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$select public.set_my_archer_training_mode((select id from mode_session),'collective')$$,
 '42501',null,'another Archer cannot change the owner session mode'
);
reset role;
select * from extensions.finish();
rollback;
