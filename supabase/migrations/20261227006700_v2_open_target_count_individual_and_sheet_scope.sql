-- Final target counts apply to individual courses as well as shared collective courses.
-- Each participant score sheet can also close independently within the common course ceiling.
-- Participant score sheets retain an independent final count, bounded by the common course count when present.
begin;

create or replace function public.validate_my_archer_training_open_course_target_count(
  p_course_id uuid,
  p_target_count integer
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_status public.user_account_status;
  v_session_id uuid;
  v_snapshot jsonb;
  v_existing integer;
  v_validated_at timestamptz;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
  if p_course_id is null or p_target_count is null or p_target_count not between 1 and 1000 then
    raise exception 'The final target count must be between 1 and 1,000' using errcode='22023';
  end if;
  select c.session_id,c.configuration_snapshot,c.validated_target_count
    into v_session_id,v_snapshot,v_existing
  from public.archer_training_courses c
  where c.id=p_course_id and c.account_id=v_actor
  for update;
  if not found then raise exception 'Training course not found' using errcode='42501'; end if;
  if v_snapshot->'course'->>'targetMode' is distinct from 'open' then
    raise exception 'Only an Open course can have a final target count' using errcode='22023';
  end if;
  if v_existing is not null then raise exception 'The final target count has already been validated' using errcode='23505'; end if;
  if p_target_count>pg_catalog.jsonb_array_length(coalesce(v_snapshot->'targets','[]'::jsonb)) then
    raise exception 'The final count cannot exceed the number of targets configured on the course' using errcode='22023';
  end if;
  if exists(
    select 1 from public.archer_training_scorecard_shots shot
    cross join lateral pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality target_row(target_json,target_order)
    where shot.session_id=v_session_id and shot.account_id=v_actor
      and shot.target_id=(target_row.target_json->'target'->>'id')::uuid and target_row.target_order>p_target_count
  ) or exists(
    select 1 from public.archer_training_participant_scorecards sc
    join public.archer_training_participant_scorecard_shots shot on shot.scorecard_id=sc.id
    cross join lateral pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality target_row(target_json,target_order)
    where sc.session_id=v_session_id and sc.owner_account_id=v_actor
      and shot.target_id=(target_row.target_json->'target'->>'id')::uuid and target_row.target_order>p_target_count
  ) then
    raise exception 'An arrow is already recorded beyond the final target count; correct the score sheet before validating' using errcode='22023';
  end if;
  v_validated_at:=pg_catalog.clock_timestamp();
  update public.archer_training_courses
  set validated_target_count=p_target_count,target_count_validated_at=v_validated_at
  where id=p_course_id and account_id=v_actor;
  return pg_catalog.jsonb_build_object('course_id',p_course_id,'validated_target_count',p_target_count,'target_count_validated_at',v_validated_at);
end;
$$;

create or replace function public.validate_my_archer_training_participant_scorecard_target_count(
  p_scorecard_id uuid,
  p_target_count integer
)
returns jsonb language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_session_id uuid;
  v_snapshot jsonb;
  v_course_count integer;
  v_existing integer;
  v_sheet_status text;
  v_max_count integer;
  v_validated_at timestamptz;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_scorecard_id is null or p_target_count is null or p_target_count not between 1 and 1000 then
    raise exception 'The participant final target count must be between 1 and 1,000' using errcode='22023';
  end if;
  select sc.session_id,c.configuration_snapshot,c.validated_target_count,sc.validated_target_count,sc.status
    into v_session_id,v_snapshot,v_course_count,v_existing,v_sheet_status
  from public.archer_training_participant_scorecards sc
  join public.archer_training_courses c on c.id=sc.course_id and c.account_id=sc.owner_account_id
  where sc.id=p_scorecard_id and sc.owner_account_id=v_actor
  for update of sc;
  if not found then raise exception 'Participant score sheet not found' using errcode='42501'; end if;
  if v_existing is not null then raise exception 'The participant final target count has already been validated' using errcode='23505'; end if;
  if v_sheet_status<>'in_progress' then raise exception 'Only an open participant score sheet can have its final target count validated' using errcode='22023'; end if;
  if v_snapshot->'course'->>'targetMode' is distinct from 'open' then
    raise exception 'Only a participant score sheet on an Open course can have an individual final target count' using errcode='22023';
  end if;
  if not exists(select 1 from public.archer_training_sessions s where s.id=v_session_id and s.account_id=v_actor and s.training_mode='collective') then
    raise exception 'Only the owner of a collective training session can validate participant target counts' using errcode='42501';
  end if;
  v_max_count:=pg_catalog.jsonb_array_length(coalesce(v_snapshot->'targets','[]'::jsonb));
  if v_course_count is not null then v_max_count:=least(v_max_count,v_course_count); end if;
  if p_target_count>v_max_count then
    raise exception 'The participant count cannot exceed the common course target count' using errcode='22023';
  end if;
  if exists(
    select 1 from public.archer_training_participant_scorecard_shots shot
    cross join lateral pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality target_row(target_json,target_order)
    where shot.scorecard_id=p_scorecard_id
      and shot.target_id=(target_row.target_json->'target'->>'id')::uuid and target_row.target_order>p_target_count
  ) then
    raise exception 'An arrow is already recorded beyond this participant final target count; correct the score sheet before validating' using errcode='22023';
  end if;
  v_validated_at:=pg_catalog.clock_timestamp();
  update public.archer_training_participant_scorecards
  set validated_target_count=p_target_count,target_count_validated_at=v_validated_at
  where id=p_scorecard_id and owner_account_id=v_actor;
  return pg_catalog.jsonb_build_object('scorecard_id',p_scorecard_id,'validated_target_count',p_target_count,'target_count_validated_at',v_validated_at);
end;
$$;

commit;


-- Enforce both the common course ceiling and the participant's own final count.
begin;
create or replace function app_private.enforce_participant_scorecard_target_count()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  v_sheet_count integer;
  v_course_count integer;
  v_count integer;
  v_snapshot jsonb;
  v_order bigint;
begin
  select sc.validated_target_count,c.validated_target_count,c.configuration_snapshot
    into v_sheet_count,v_course_count,v_snapshot
  from public.archer_training_participant_scorecards sc
  join public.archer_training_courses c on c.id=sc.course_id
  where sc.id=new.scorecard_id;
  v_count:=case
    when v_sheet_count is null then v_course_count
    when v_course_count is null then v_sheet_count
    else least(v_sheet_count,v_course_count)
  end;
  if v_count is not null then
    select target_row.target_order into v_order
    from pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality target_row(target_json,target_order)
    where target_row.target_json->'target'->>'id'=new.target_id::text;
    if v_order is null or v_order>v_count then
      raise exception 'This participant score sheet cannot record targets beyond its effective final count of %',v_count using errcode='22023';
    end if;
  end if;
  return new;
end;
$$;
commit;
