begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(3);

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

select * from extensions.finish();
rollback;
