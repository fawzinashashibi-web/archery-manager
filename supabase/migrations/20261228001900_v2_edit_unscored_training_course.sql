-- Allow editing a saved course only while no participant has recorded any arrow impact.
begin;

create function public.update_my_archer_training_course(
 p_course_id uuid,
 p_session_id uuid,
 p_course_order integer,
 p_course_name text,
 p_configuration_snapshot jsonb
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_name text:=pg_catalog.btrim(coalesce(p_course_name,''));
 v_existing public.archer_training_courses%rowtype;
 v_targets jsonb;
 v_ruleset jsonb;
 v_format_id text;
 v_category_id text;
begin
 if v_actor is null or not exists(
  select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
 ) then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;

 select * into v_existing
 from public.archer_training_courses c
 where c.id=p_course_id and c.session_id=p_session_id and c.account_id=v_actor
 for update;
 if not found then
  raise exception 'Training course not found' using errcode='42501';
 end if;

 if p_course_order<>v_existing.course_order
  or pg_catalog.char_length(v_name) not between 1 and 160
  or p_configuration_snapshot is null
  or pg_catalog.jsonb_typeof(p_configuration_snapshot)<>'object'
  or pg_catalog.pg_column_size(p_configuration_snapshot)>1048576
  or pg_catalog.jsonb_typeof(p_configuration_snapshot->'course')<>'object'
  or pg_catalog.jsonb_typeof(p_configuration_snapshot->'targets')<>'array'
  or pg_catalog.jsonb_array_length(p_configuration_snapshot->'targets') not between 1 and 1000
  or pg_catalog.jsonb_typeof(p_configuration_snapshot->'rulesetSnapshot'->'configuration')<>'object'
  or p_configuration_snapshot->>'activityId'<>p_session_id::text
  or p_configuration_snapshot->'course'->>'activityId'<>p_session_id::text
  or p_configuration_snapshot->'course'->>'id'<>v_existing.configuration_snapshot->'course'->>'id' then
  raise exception 'Invalid training course update snapshot' using errcode='22023';
 end if;

 if exists(
  select 1
  from public.archer_training_participant_scorecard_shots shot
  join public.archer_training_participant_scorecards sc
   on sc.id=shot.scorecard_id and sc.course_id=p_course_id
  where exists(
   select 1
   from pg_catalog.jsonb_array_elements(v_existing.configuration_snapshot->'targets') old_target
   where shot.target_id=(old_target->'target'->>'id')::uuid
  )
 ) or exists(
  select 1 from public.archer_training_scorecard_shots shot
  where shot.session_id=p_session_id and shot.account_id=v_actor
   and exists(
    select 1
    from pg_catalog.jsonb_array_elements(v_existing.configuration_snapshot->'targets') old_target
    where shot.target_id=(old_target->'target'->>'id')::uuid
   )
 ) then
  raise exception 'A course with recorded arrow impacts cannot be edited' using errcode='55000';
 end if;

 v_targets:=p_configuration_snapshot->'targets';
 v_ruleset:=p_configuration_snapshot->'rulesetSnapshot'->'configuration';
 v_format_id:=p_configuration_snapshot->'course'->>'shootingFormatId';
 v_category_id:=p_configuration_snapshot->'course'->>'scoringCategoryId';

 if v_format_id is null
  or pg_catalog.jsonb_typeof(v_ruleset->'shootingFormats')<>'array'
  or not exists(
   select 1 from pg_catalog.jsonb_array_elements(v_ruleset->'shootingFormats') f
   where f->>'id'=v_format_id
  )
  or (v_category_id is not null and (
   pg_catalog.jsonb_typeof(v_ruleset->'categories')<>'array'
   or not exists(select 1 from pg_catalog.jsonb_array_elements(v_ruleset->'categories') c where c->>'id'=v_category_id)
  )) then
  raise exception 'The selected shooting format or scoring category is missing from the frozen ruleset' using errcode='22023';
 end if;

 if exists(
  select 1 from pg_catalog.jsonb_array_elements(v_targets) t
  where pg_catalog.jsonb_typeof(t)<>'object'
   or pg_catalog.jsonb_typeof(t->'target')<>'object'
   or coalesce(t->'target'->>'id','')=''
   or coalesce(t->'target'->>'number','')=''
   or coalesce(t->'target'->>'kind','') not in ('simple','composite')
 ) then
  raise exception 'A target in the course snapshot is incomplete' using errcode='22023';
 end if;

 if (select count(distinct t->'target'->>'id') from pg_catalog.jsonb_array_elements(v_targets) t)
  <>pg_catalog.jsonb_array_length(v_targets) then
  raise exception 'Target identifiers must be unique within a course snapshot' using errcode='22023';
 end if;

 delete from public.archer_training_participant_scorecard_targets
 where scorecard_id in (
  select sc.id from public.archer_training_participant_scorecards sc
  where sc.course_id=p_course_id and sc.owner_account_id=v_actor
 );

 update public.archer_training_courses
 set course_name=v_name,configuration_snapshot=p_configuration_snapshot,
  validated_target_count=null,target_count_validated_at=null
 where id=p_course_id and account_id=v_actor;

 return p_course_id;
end;
$$;

revoke all on function public.update_my_archer_training_course(uuid,uuid,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.update_my_archer_training_course(uuid,uuid,integer,text,jsonb) to authenticated;

comment on function public.update_my_archer_training_course(uuid,uuid,integer,text,jsonb) is
 'Updates an owned course snapshot only before any arrow impact exists; historical scored targets remain immutable.';

commit;
