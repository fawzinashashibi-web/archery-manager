-- Individual final target count for each participant on a shared Open course.
begin;

alter table public.archer_training_participant_scorecards
  add column validated_target_count integer
  constraint archer_training_participant_scorecards_target_count_check
  check (validated_target_count is null or validated_target_count between 1 and 1000),
  add column target_count_validated_at timestamptz;

create function public.validate_my_archer_training_participant_scorecard_target_count(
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
  if v_course_count is not null then raise exception 'The common Open course target count has already been validated' using errcode='22023'; end if;
  if v_snapshot->'course'->>'targetMode' is distinct from 'open' then
    raise exception 'Only a participant score sheet on an Open course can have an individual final target count' using errcode='22023';
  end if;
  if not exists(select 1 from public.archer_training_sessions s where s.id=v_session_id and s.account_id=v_actor and s.training_mode='collective') then
    raise exception 'Only the owner of a collective training session can validate participant target counts' using errcode='42501';
  end if;
  v_max_count:=pg_catalog.jsonb_array_length(coalesce(v_snapshot->'targets','[]'::jsonb));
  if v_course_count is not null then v_max_count:=least(v_max_count,v_course_count); end if;
  if p_target_count>v_max_count then
    raise exception 'The participant count cannot exceed the validated common course length' using errcode='22023';
  end if;
  if exists(
    select 1
    from public.archer_training_participant_scorecard_shots shot
    cross join lateral pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality target_row(target_json,target_order)
    where shot.scorecard_id=p_scorecard_id
      and shot.target_id=(target_row.target_json->'target'->>'id')::uuid
      and target_row.target_order>p_target_count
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

create function app_private.enforce_participant_scorecard_target_count()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
  v_count integer;
  v_snapshot jsonb;
  v_order bigint;
begin
  select sc.validated_target_count,c.configuration_snapshot
    into v_count,v_snapshot
  from public.archer_training_participant_scorecards sc
  join public.archer_training_courses c on c.id=sc.course_id
  where sc.id=new.scorecard_id;
  if v_count is not null then
    select target_row.target_order into v_order
    from pg_catalog.jsonb_array_elements(v_snapshot->'targets') with ordinality target_row(target_json,target_order)
    where target_row.target_json->'target'->>'id'=new.target_id::text;
    if v_order is null or v_order>v_count then
      raise exception 'This participant score sheet is validated through target %, later targets cannot be recorded',v_count using errcode='22023';
    end if;
  end if;
  return new;
end;
$$;
create trigger archer_training_participant_shots_enforce_sheet_target_count
before insert or update on public.archer_training_participant_scorecard_shots
for each row execute function app_private.enforce_participant_scorecard_target_count();

create or replace function public.get_my_archer_training_participant_scorecards(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',sc.id,'session_id',sc.session_id,'participant_id',sc.participant_id,
  'participant_first_name',p.first_name,'participant_last_name',p.last_name,
  'participant_is_visitor',p.is_visitor,'course_id',sc.course_id,
  'course_name',c.course_name,'course_order',c.course_order,'status',sc.status,
  'validated_target_count',sc.validated_target_count,
  'target_count_validated_at',sc.target_count_validated_at,
  'created_at',sc.created_at,'updated_at',sc.updated_at
 ) order by p.created_at,c.course_order,p.id),'[]'::jsonb)
 into v_result
 from public.archer_training_participant_scorecards sc
 join public.archer_training_participants p on p.id=sc.participant_id and p.owner_account_id=v_actor
 join public.archer_training_courses c on c.id=sc.course_id and c.account_id=v_actor
 where sc.owner_account_id=v_actor and sc.session_id=p_session_id;
 return v_result;
end;
$$;

revoke all on function public.validate_my_archer_training_participant_scorecard_target_count(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.validate_my_archer_training_participant_scorecard_target_count(uuid,integer) to authenticated;
revoke all on function app_private.enforce_participant_scorecard_target_count() from public,anon,authenticated;
commit;
