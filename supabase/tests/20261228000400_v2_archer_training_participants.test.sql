begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(13);
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
('69500000-0000-4000-8000-000000000001','authenticated','authenticated','participant-owner@example.test','x',now(),'{}','{}',now(),now()),
('69500000-0000-4000-8000-000000000002','authenticated','authenticated','participant-other@example.test','x',now(),'{}','{}',now(),now());

set local role authenticated;
select set_config('request.jwt.claim.sub','69500000-0000-4000-8000-000000000001',true);
create temporary table participant_session(id uuid);
grant select,insert on participant_session to authenticated;
select extensions.lives_ok(
 $$insert into participant_session select public.save_my_archer_training_session(date '2026-12-28','Collectif test','Terrain',60,'',null)$$,
 'an Archer can create a session for a collective training'
);
select extensions.lives_ok(
 $$$select public.set_my_archer_training_mode((select id from participant_session),'collective')$$,
 'the session can be marked collective before defining its shared programme'
);
create temporary table participant_course(id uuid);
grant select,insert on participant_course to authenticated;
select extensions.lives_ok(
 $$insert into participant_course select public.save_my_archer_training_course((select id from participant_session),1,'Parcours commun','{"id":"participant-snap","activityId":"participant-activity","courseId":"participant-course","capturedAt":"2026-12-28T08:00:00Z","createdAt":"2026-12-28T08:00:00Z","course":{"id":"participant-course","activityId":"participant-activity","name":"Parcours commun","order":1,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"participant-course","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-28T08:00:00Z","createdAt":"2026-12-28T08:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1","arrowsPerShootingUnit":1,"additionalRules":{}}]}},"targets":[{"target":{"id":"69500000-0000-4000-8000-000000000011","number":"1","kind":"simple"}}]}'::jsonb)$$,
 'the owner can save the common course before adding participants'
);
select extensions.lives_ok(
 $$$select public.save_my_archer_training_course((select id from participant_session),2,'Parcours complémentaire','{"id":"participant-snap-2","activityId":"participant-activity","courseId":"participant-course-2","capturedAt":"2026-12-28T09:00:00Z","createdAt":"2026-12-28T09:00:00Z","course":{"id":"participant-course-2","activityId":"participant-activity","name":"Parcours complémentaire","order":2,"shootingFormatId":"format-1","scoringCategoryId":"cat-1"},"rulesetSnapshot":{"id":"rules-1","courseId":"participant-course-2","rulesetId":"ruleset-1","rulesetName":"Amical","rulesetVersion":"1","capturedAt":"2026-12-28T09:00:00Z","createdAt":"2026-12-28T09:00:00Z","configuration":{"categories":[{"id":"cat-1"}],"shootingFormats":[{"id":"format-1","arrowsPerShootingUnit":1,"additionalRules":{}}]}},"targets":[{"target":{"id":"69500000-0000-4000-8000-000000000012","number":"1","kind":"simple"}}]}'::jsonb)$$,
 'a collective session can add a second course to its common programme'
);
create temporary table participant_row(id uuid);
grant select,insert on participant_row to authenticated;
select extensions.lives_ok(
 $$insert into participant_row select public.add_my_archer_training_visitor((select id from participant_session),'Camille','Visiteur')$$,
 'the owner can add a temporary visitor without creating an Archer account'
);
select extensions.is(
 jsonb_array_length(public.get_my_archer_training_participant_scorecards((select id from participant_session))),
  2,
 'adding a participant automatically creates one score sheet for each of the two shared courses'
);
create temporary table participant_scorecard(id uuid);
grant select,insert on participant_scorecard to authenticated;
insert into participant_scorecard
select (sheet.value->>'id')::uuid
from pg_catalog.jsonb_array_elements(public.get_my_archer_training_participant_scorecards((select id from participant_session))) sheet(value)
where sheet.value->>'course_order'='1'
limit 1;
select extensions.throws_ok(
 $$select public.save_my_archer_training_participant_arrow((select id from participant_scorecard),1,'69500000-0000-4000-8000-000000000011',null,null,2,'miss',null,null,false)$$,
 '22023',null,'an arrow beyond the frozen shooting-format quota is rejected'
);
select extensions.lives_ok(
 $$select public.save_my_archer_training_participant_arrow((select id from participant_scorecard),1,'69500000-0000-4000-8000-000000000011',null,null,1,'miss',null,null,false)$$,
 'an arrow within the frozen shooting-format quota is accepted'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69500000-0000-4000-8000-000000000002',true);
select extensions.throws_ok(
 $$$select public.get_my_archer_training_participants((select id from participant_session))$$,
 '42501',null,'another Archer cannot read the session owner participant roster'
);
select extensions.throws_ok(
 $$$select public.remove_my_archer_training_participant((select id from participant_row))$$,
 '42501',null,'another Archer cannot remove a participant from a foreign session'
);
select extensions.throws_ok(
 $$$select count(*) from public.archer_training_participants$$,
 '42501',null,'authenticated users cannot read the participant table directly'
);
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub','69500000-0000-4000-8000-000000000001',true);
select extensions.lives_ok(
 $$$select public.remove_my_archer_training_participant((select id from participant_row))$$,
 'the session owner can remove their temporary visitor'
);
select extensions.is(
 jsonb_array_length(public.get_my_archer_training_participant_scorecards((select id from participant_session))),
 0,
 'removing a participant cascades to their generated score sheets'
);
reset role;
select * from extensions.finish();
rollback;
