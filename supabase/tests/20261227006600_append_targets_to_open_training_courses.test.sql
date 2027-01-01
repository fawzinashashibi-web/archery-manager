begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);

insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values('69660000-0000-4000-8000-000000000001','authenticated','authenticated','open-append@example.test','x',now(),'{}','{}',now(),now());

select extensions.ok(
 pg_catalog.to_regprocedure('public.append_my_archer_training_open_course_targets(uuid,jsonb)') is not null,
 'Open course target append RPC exists'
);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.append_my_archer_training_open_course_targets(uuid,jsonb)','EXECUTE'),
 'authenticated owners can call the append RPC'
);
select extensions.ok(
 not pg_catalog.has_function_privilege('anon','public.append_my_archer_training_open_course_targets(uuid,jsonb)','EXECUTE'),
 'anonymous visitors cannot append course targets'
);

set local role authenticated;
select set_config('request.jwt.claim.sub','69660000-0000-4000-8000-000000000001',true);
create temporary table append_session(id uuid);
grant select,insert on append_session to authenticated;
insert into append_session
select public.save_my_archer_training_session(date '2026-12-27','Séance Open','Terrain',90,'',null);

create temporary table append_course(id uuid);
grant select,insert on append_course to authenticated;
create temporary table append_snapshot(payload jsonb);
grant select,insert on append_snapshot to authenticated;

insert into append_snapshot
select pg_catalog.jsonb_build_object(
 'id','snapshot-original',
 'activityId',(select id::text from append_session),
 'courseId','69660000-0000-4000-8000-000000000010',
 'capturedAt','2026-12-27T08:00:00Z','createdAt','2026-12-27T08:00:00Z',
 'course',pg_catalog.jsonb_build_object(
  'id','69660000-0000-4000-8000-000000000010',
  'activityId',(select id::text from append_session),
  'name','Parcours Open','order',1,'targetMode','open','shootingFormatId','format-open','scoringCategoryId','category-open'
 ),
 'rulesetSnapshot',pg_catalog.jsonb_build_object(
  'id','rules-open','courseId','69660000-0000-4000-8000-000000000010',
  'rulesetId','rules-open','rulesetName','Amical','rulesetVersion','1',
  'capturedAt','2026-12-27T08:00:00Z','createdAt','2026-12-27T08:00:00Z',
  'configuration',pg_catalog.jsonb_build_object(
   'categories',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','category-open')),
   'shootingFormats',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','format-open')),
   'targetTypes',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('id','type-3d'))
  )
 ),
 'targets',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
  'target',pg_catalog.jsonb_build_object(
   'id','69660000-0000-4000-8000-000000000011',
   'activityId',(select id::text from append_session),
   'courseId','69660000-0000-4000-8000-000000000010',
   'number','1','kind','simple','targetTypeId','type-3d'
  ),
  'components','[]'::jsonb,'positions','[]'::jsonb,'componentPositions','[]'::jsonb,
  'shootingConfigurations',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
   'configuration',pg_catalog.jsonb_build_object(
    'id','69660000-0000-4000-8000-000000000012',
    'activityTargetId','69660000-0000-4000-8000-000000000011',
    'shootingFormatId','format-open'
   )
  ))
 ))
);
insert into append_course
select public.save_my_archer_training_course(
 (select id from append_session),1,'Parcours Open',(select payload from append_snapshot)
);

select extensions.lives_ok(
 $$select public.append_my_archer_training_open_course_targets(
  (select id from append_course),
  (select payload || pg_catalog.jsonb_build_object('targets',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
   'target',pg_catalog.jsonb_build_object(
    'id','69660000-0000-4000-8000-000000000013',
    'activityId',(select id::text from append_session),
    'courseId','69660000-0000-4000-8000-000000000010',
    'number','2','kind','simple','targetTypeId','type-3d'
   ),
   'components','[]'::jsonb,'positions','[]'::jsonb,'componentPositions','[]'::jsonb,
   'shootingConfigurations',pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'configuration',pg_catalog.jsonb_build_object(
     'id','69660000-0000-4000-8000-000000000014',
     'activityTargetId','69660000-0000-4000-8000-000000000013',
     'shootingFormatId','format-open'
    )
   ))
  )))
  from append_snapshot)
 )$$,
 'owner can append a new target to their unvalidated Open course'
);
select extensions.is(
 pg_catalog.jsonb_array_length(public.get_my_archer_training_courses((select id from append_session))->0->'configuration_snapshot'->'targets'),
 2,'the appended target is persisted alongside the original target'
);
select extensions.is(
 public.get_my_archer_training_courses((select id from append_session))->0->'configuration_snapshot'->'targets'->1->'target'->>'number',
 '2','the appended target keeps the next sequential number'
);
select extensions.lives_ok(
 $$select public.validate_my_archer_training_open_course_target_count((select id from append_course),2)$$,
 'an individual Open training course can validate its final target count'
);
select extensions.is(
 public.get_my_archer_training_courses((select id from append_session))->0->>'validated_target_count',
 '2','the individual course final target count is persisted'
);

reset role;
select * from extensions.finish();
rollback;
