begin;

alter table public.archer_training_courses
  add column validated_target_count integer
  constraint archer_training_courses_validated_target_count_check
  check (validated_target_count is null or validated_target_count between 1 and 1000),
  add column target_count_validated_at timestamptz;

create function public.validate_my_archer_training_open_course_target_count(
  p_course_id uuid,
  p_target_count integer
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
  v_snapshot jsonb;
  v_existing integer;
  v_validated_at timestamptz;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  select ua.status into v_status
  from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_course_id is null or p_target_count is null or p_target_count not between 1 and 1000 then
    raise exception 'The final target count must be between 1 and 1,000' using errcode='22023';
  end if;

  select c.session_id,c.configuration_snapshot,c.validated_target_count
    into v_session_id,v_snapshot,v_existing
  from public.archer_training_courses c
  where c.id=p_course_id and c.account_id=v_actor
  for update;
  if not found then
    raise exception 'Training course not found' using errcode='42501';
  end if;
  if v_snapshot->'course'->>'targetMode' is distinct from 'open' then
    raise exception 'Only an Open course can have a final target count' using errcode='22023';
  end if;
  if v_existing is not null then
    raise exception 'The final target count has already been validated' using errcode='23505';
  end if;
  if not exists(
    select 1 from public.archer_training_sessions s
    where s.id=v_session_id and s.account_id=v_actor and s.training_mode='collective'
  ) then
    raise exception 'Only the owner of a collective training session can validate its common Open course' using errcode='42501';
  end if;
  if p_target_count > pg_catalog.jsonb_array_length(coalesce(v_snapshot->'targets','[]'::jsonb)) then
    raise exception 'The final count cannot exceed the number of targets configured on the shared course' using errcode='22023';
  end if;
  if exists(
    select 1
    from public.archer_training_scorecard_shots shot
    cross join lateral pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality target_row(target_json,target_order)
    where shot.session_id=v_session_id and shot.account_id=v_actor
      and shot.target_id=(target_row.target_json->'target'->>'id')::uuid
      and target_row.target_order>p_target_count
  ) or exists(
    select 1
    from public.archer_training_participant_scorecards sc
    join public.archer_training_participant_scorecard_shots shot on shot.scorecard_id=sc.id
    cross join lateral pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality target_row(target_json,target_order)
    where sc.session_id=v_session_id and sc.owner_account_id=v_actor
      and shot.target_id=(target_row.target_json->'target'->>'id')::uuid
      and target_row.target_order>p_target_count
  ) then
    raise exception 'An arrow is already recorded beyond the final target count; correct the score sheet before validating' using errcode='22023';
  end if;

  v_validated_at:=pg_catalog.clock_timestamp();
  update public.archer_training_courses
  set validated_target_count=p_target_count,target_count_validated_at=v_validated_at
  where id=p_course_id and account_id=v_actor;

  return pg_catalog.jsonb_build_object(
    'course_id',p_course_id,
    'validated_target_count',p_target_count,
    'target_count_validated_at',v_validated_at
  );
end;
$$;

revoke all on function public.validate_my_archer_training_open_course_target_count(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.validate_my_archer_training_open_course_target_count(uuid,integer) to authenticated;

comment on function public.validate_my_archer_training_open_course_target_count(uuid,integer) is
  'Stores the final number of targets for the owner''s collective Open training course, without modifying its frozen course snapshot.';


create or replace function public.get_my_archer_training_courses(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_status public.user_account_status; v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',c.id,'session_id',c.session_id,'course_order',c.course_order,'course_name',c.course_name,
  'configuration_snapshot',c.configuration_snapshot,'created_at',c.created_at,
  'validated_target_count',c.validated_target_count,
  'target_count_validated_at',c.target_count_validated_at
 ) order by c.course_order,c.id),'[]'::jsonb)
 into v_result from public.archer_training_courses c
 where c.session_id=p_session_id and c.account_id=v_actor;
 return v_result;
end;
$$;

commit;
