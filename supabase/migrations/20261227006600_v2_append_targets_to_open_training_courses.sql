-- Append targets to an existing Open course without replacing its frozen ruleset or recorded impacts.
begin;

create function public.append_my_archer_training_open_course_targets(
 p_course_id uuid,
 p_configuration_snapshot jsonb
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_status public.user_account_status;
 v_session_id uuid;
 v_existing jsonb;
 v_new_targets jsonb;
 v_old_count integer;
 v_added_count integer;
 v_total_count integer;
 v_target jsonb;
 v_target_id text;
 v_expected_number text;
 v_type_id text;
 v_format_id text;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if p_course_id is null or p_configuration_snapshot is null
  or pg_catalog.jsonb_typeof(p_configuration_snapshot)<>'object'
  or pg_catalog.pg_column_size(p_configuration_snapshot)>1048576
  or pg_catalog.jsonb_typeof(p_configuration_snapshot->'targets')<>'array' then
  raise exception 'Invalid Open course target payload' using errcode='22023';
 end if;

 select c.session_id,c.configuration_snapshot
 into v_session_id,v_existing
 from public.archer_training_courses c
 where c.id=p_course_id and c.account_id=v_actor
 for update;
 if not found then raise exception 'Training course not found' using errcode='42501'; end if;

 if v_existing->'course'->>'targetMode' is distinct from 'open' then
  raise exception 'Targets can only be appended to an Open course' using errcode='22023';
 end if;
 if exists(select 1 from public.archer_training_courses c where c.id=p_course_id and c.validated_target_count is not null) then
  raise exception 'The final target count has already been validated' using errcode='22023';
 end if;
 if p_configuration_snapshot->>'courseId' is distinct from v_existing->>'courseId'
  or p_configuration_snapshot->>'activityId' is distinct from v_existing->>'activityId'
  or p_configuration_snapshot->'course'->>'id' is distinct from v_existing->'course'->>'id'
  or p_configuration_snapshot->'course'->>'shootingFormatId' is distinct from v_existing->'course'->>'shootingFormatId'
  or p_configuration_snapshot->'course'->>'scoringCategoryId' is distinct from v_existing->'course'->>'scoringCategoryId'
  or p_configuration_snapshot->'rulesetSnapshot'->'configuration' is distinct from v_existing->'rulesetSnapshot'->'configuration' then
  raise exception 'Appended targets must keep the original course and frozen scoring rules' using errcode='22023';
 end if;

 v_new_targets:=p_configuration_snapshot->'targets';
 v_old_count:=pg_catalog.jsonb_array_length(coalesce(v_existing->'targets','[]'::jsonb));
 v_added_count:=pg_catalog.jsonb_array_length(v_new_targets);
 v_total_count:=v_old_count+v_added_count;
 if v_added_count<1 or v_total_count>1000 then
  raise exception 'Append between 1 and the remaining number of targets up to 1,000' using errcode='22023';
 end if;
 v_format_id:=v_existing->'course'->>'shootingFormatId';

 for v_target in
  select item from pg_catalog.jsonb_array_elements(v_new_targets) with ordinality as rows(item,ordinality)
  order by ordinality
 loop
  v_expected_number:=(v_old_count + (
   select count(*)::integer from pg_catalog.jsonb_array_elements(v_new_targets) prior(item)
   where (prior.item->'target'->>'number')::integer <= (v_target->'target'->>'number')::integer
  ))::text;
  if pg_catalog.jsonb_typeof(v_target)<>'object'
   or pg_catalog.jsonb_typeof(v_target->'target')<>'object'
   or coalesce(v_target->'target'->>'id','') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
   or v_target->'target'->>'activityId' is distinct from v_session_id::text
   or v_target->'target'->>'courseId' is distinct from v_existing->'course'->>'id'
   or v_target->'target'->>'number' !~ '^[0-9]+$'
   or v_target->'target'->>'number' is distinct from v_expected_number
   or v_target->'target'->>'kind' not in ('simple','composite')
   or pg_catalog.jsonb_typeof(v_target->'components')<>'array'
   or pg_catalog.jsonb_typeof(v_target->'positions')<>'array'
   or pg_catalog.jsonb_typeof(v_target->'componentPositions')<>'array'
   or pg_catalog.jsonb_typeof(v_target->'shootingConfigurations')<>'array' then
   raise exception 'An appended target is incomplete or does not continue the existing target numbering' using errcode='22023';
  end if;
  v_target_id:=v_target->'target'->>'id';
  if exists(select 1 from pg_catalog.jsonb_array_elements(v_existing->'targets') old_target where old_target->'target'->>'id'=v_target_id)
   or exists(select 1 from pg_catalog.jsonb_array_elements(v_new_targets) other_target where other_target->'target'->>'id'=v_target_id group by other_target->'target'->>'id' having count(*)>1) then
   raise exception 'Target identifiers must be unique across the course' using errcode='22023';
  end if;
  if v_target->'target'->>'kind'='simple' then
   v_type_id:=v_target->'target'->>'targetTypeId';
   if v_type_id is null or not exists(
    select 1 from pg_catalog.jsonb_array_elements(v_existing->'rulesetSnapshot'->'configuration'->'targetTypes') typ
    where typ->>'id'=v_type_id
   ) then raise exception 'The simple target type is absent from the frozen ruleset' using errcode='22023'; end if;
  else
   if pg_catalog.jsonb_array_length(v_target->'components') not between 1 and 20 then
    raise exception 'A composite target must contain between 1 and 20 components' using errcode='22023';
   end if;
   if exists(
    select 1 from pg_catalog.jsonb_array_elements(v_target->'components') component
    where component->'component'->>'activityTargetId' is distinct from v_target_id
     or not exists(select 1 from pg_catalog.jsonb_array_elements(v_existing->'rulesetSnapshot'->'configuration'->'targetTypes') typ where typ->>'id'=component->'component'->>'targetTypeId')
   ) then raise exception 'A composite target component is invalid for the frozen ruleset' using errcode='22023'; end if;
  end if;
  if exists(
   select 1 from pg_catalog.jsonb_array_elements(v_target->'shootingConfigurations') shooting
   where shooting->'configuration'->>'activityTargetId' is distinct from v_target_id
    or shooting->'configuration'->>'shootingFormatId' is distinct from v_format_id
  ) then raise exception 'A target shooting configuration does not match the frozen format' using errcode='22023'; end if;
 end loop;

 update public.archer_training_courses
 set configuration_snapshot=pg_catalog.jsonb_set(
   v_existing,'{targets}',coalesce(v_existing->'targets','[]'::jsonb)||v_new_targets,true
 )
 where id=p_course_id and account_id=v_actor;

 return pg_catalog.jsonb_build_object(
  'course_id',p_course_id,
  'added_count',v_added_count,
  'total_count',v_total_count
 );
end;
$$;

revoke all on function public.append_my_archer_training_open_course_targets(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.append_my_archer_training_open_course_targets(uuid,jsonb) to authenticated;
comment on function public.append_my_archer_training_open_course_targets(uuid,jsonb) is
 'Appends newly configured targets to an owner-scoped Open training course before final count validation, preserving its frozen scoring rules and all existing participant scorecard impacts.';

commit;
