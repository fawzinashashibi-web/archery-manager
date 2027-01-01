-- Archery Manager V2
-- Participant-specific arrow impacts for automatically generated training sheets.
begin;
create table public.archer_training_participant_scorecard_shots (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 scorecard_id uuid not null references public.archer_training_participant_scorecards(id) on delete cascade,
 target_number integer not null check(target_number between 1 and 1000),
 target_id uuid not null,
 target_component_id uuid,
 target_position_id uuid,
 shot_number integer not null check(shot_number between 1 and 20),
 result text not null check(result in ('hit','miss','not_shot')),
 hit_zone_id uuid,
 zone_code text,
 is_spot boolean not null default false,
 created_at timestamptz not null default pg_catalog.clock_timestamp(),
 updated_at timestamptz not null default pg_catalog.clock_timestamp(),
 constraint archer_training_participant_shots_zone_length check(zone_code is null or pg_catalog.char_length(zone_code) between 1 and 40),
 constraint archer_training_participant_shots_result_consistency check(
  (result='hit' and hit_zone_id is not null and zone_code is not null) or
  (result in ('miss','not_shot') and hit_zone_id is null and zone_code is null and not is_spot)
 )
);
create unique index archer_training_participant_shots_unique_lane_arrow
 on public.archer_training_participant_scorecard_shots(
  scorecard_id,target_id,
  coalesce(target_component_id,'00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(target_position_id,'00000000-0000-0000-0000-000000000000'::uuid),shot_number
 );
create index archer_training_participant_shots_scorecard_idx
 on public.archer_training_participant_scorecard_shots(scorecard_id,target_number,shot_number);
create trigger archer_training_participant_shots_set_updated_at
before update on public.archer_training_participant_scorecard_shots
for each row execute function app_private.set_updated_at();
alter table public.archer_training_participant_scorecard_shots enable row level security;
alter table public.archer_training_participant_scorecard_shots force row level security;
revoke all on table public.archer_training_participant_scorecard_shots from public,anon,authenticated,service_role;

create function public.get_my_archer_training_participant_scorecard_shots(p_scorecard_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.archer_training_participant_scorecards sc where sc.id=p_scorecard_id and sc.owner_account_id=v_actor) then
  raise exception 'Training score sheet not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',m.id,'target_number',m.target_number,'target_id',m.target_id,
  'target_component_id',m.target_component_id,'target_position_id',m.target_position_id,
  'shot_number',m.shot_number,'result',m.result,'hit_zone_id',m.hit_zone_id,
  'zone_code',m.zone_code,'is_spot',m.is_spot,'created_at',m.created_at,'updated_at',m.updated_at
 ) order by m.target_number,m.target_id,m.target_component_id,m.target_position_id,m.shot_number),'[]'::jsonb)
 into v_result from public.archer_training_participant_scorecard_shots m
 where m.scorecard_id=p_scorecard_id;
 return v_result;
end;
$$;

create function public.save_my_archer_training_participant_arrow(
 p_scorecard_id uuid,p_target_number integer,p_target_id uuid,
 p_target_component_id uuid,p_target_position_id uuid,
 p_shot_number integer,p_result text,p_hit_zone_id uuid,p_zone_code text,p_is_spot boolean
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_session uuid;v_course uuid;v_snapshot jsonb;v_id uuid;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 select sc.session_id,sc.course_id,c.configuration_snapshot into v_session,v_course,v_snapshot
 from public.archer_training_participant_scorecards sc
 join public.archer_training_courses c on c.id=sc.course_id and c.account_id=sc.owner_account_id
 where sc.id=p_scorecard_id and sc.owner_account_id=v_actor;
 if v_session is null then raise exception 'Training score sheet not found' using errcode='42501'; end if;
 if p_target_number is null or p_target_number not between 1 and 1000 or p_target_id is null
  or p_shot_number is null or p_shot_number not between 1 and 20
  or p_result is null or p_result not in ('hit','miss','not_shot') or p_is_spot is null
  or (p_result='hit' and (p_hit_zone_id is null or p_zone_code is null or pg_catalog.char_length(pg_catalog.btrim(p_zone_code)) not between 1 and 40))
  or (p_result in ('miss','not_shot') and (p_hit_zone_id is not null or p_zone_code is not null or p_is_spot)) then
  raise exception 'Invalid arrow impact' using errcode='22023';
 end if;
 if not exists(
  select 1 from pg_catalog.jsonb_array_elements(v_snapshot->'targets') t
  where t->'target'->>'id'=p_target_id::text and t->'target'->>'number'=p_target_number::text
   and (
    (t->'target'->>'kind'='simple' and p_target_component_id is null
     and (p_target_position_id is null or exists(select 1 from pg_catalog.jsonb_array_elements(t->'positions') pos where pos->>'id'=p_target_position_id::text)))
    or
    (t->'target'->>'kind'='composite' and p_target_component_id is not null and p_target_position_id is not null
     and exists(select 1 from pg_catalog.jsonb_array_elements(t->'components') comp where comp->'component'->>'id'=p_target_component_id::text)
     and exists(select 1 from pg_catalog.jsonb_array_elements(t->'componentPositions') lane where lane->>'targetComponentId'=p_target_component_id::text and lane->>'targetPositionId'=p_target_position_id::text))
   )
   and (p_result<>'hit' or exists(
    select 1 from pg_catalog.jsonb_array_elements(v_snapshot->'rulesetSnapshot'->'configuration'->'targetZones') z
    where z->>'id'=p_hit_zone_id::text and z->>'code'=pg_catalog.btrim(p_zone_code)
     and (
      (t->'target'->>'kind'='simple' and z->>'targetTypeId'=t->'target'->>'targetTypeId')
      or (t->'target'->>'kind'='composite' and exists(
       select 1 from pg_catalog.jsonb_array_elements(t->'components') comp
       where comp->'component'->>'id'=p_target_component_id::text and comp->'component'->>'targetTypeId'=z->>'targetTypeId'
      ))
     )
     and p_is_spot=(coalesce((z->>'isSpot')='true',false) or pg_catalog.upper(z->>'code')='SPOT')
   ))
 ) then raise exception 'Arrow impact does not match the saved course snapshot' using errcode='22023'; end if;
 insert into public.archer_training_participant_scorecard_shots(
  scorecard_id,target_number,target_id,target_component_id,target_position_id,
  shot_number,result,hit_zone_id,zone_code,is_spot
 ) values(p_scorecard_id,p_target_number,p_target_id,p_target_component_id,p_target_position_id,
  p_shot_number,p_result,p_hit_zone_id,nullif(pg_catalog.btrim(p_zone_code),''),p_is_spot)
 on conflict(scorecard_id,target_id,
  (coalesce(target_component_id,'00000000-0000-0000-0000-000000000000'::uuid)),
  (coalesce(target_position_id,'00000000-0000-0000-0000-000000000000'::uuid)),shot_number)
 do update set result=excluded.result,hit_zone_id=excluded.hit_zone_id,zone_code=excluded.zone_code,
  is_spot=excluded.is_spot,updated_at=pg_catalog.clock_timestamp()
 returning id into v_id;
 return v_id;
end;
$$;

create function public.delete_my_archer_training_participant_arrow(p_shot_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_deleted integer;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 delete from public.archer_training_participant_scorecard_shots m
 using public.archer_training_participant_scorecards sc
 where m.id=p_shot_id and sc.id=m.scorecard_id and sc.owner_account_id=v_actor;
 get diagnostics v_deleted=row_count;
 if v_deleted=0 then raise exception 'Arrow mark not found' using errcode='42501'; end if;
end;
$$;
revoke all on function public.get_my_archer_training_participant_scorecard_shots(uuid) from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_training_participant_arrow(uuid,integer,uuid,uuid,uuid,integer,text,uuid,text,boolean) from public,anon,authenticated,service_role;
revoke all on function public.delete_my_archer_training_participant_arrow(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_participant_scorecard_shots(uuid) to authenticated;
grant execute on function public.save_my_archer_training_participant_arrow(uuid,integer,uuid,uuid,uuid,integer,text,uuid,text,boolean) to authenticated;
grant execute on function public.delete_my_archer_training_participant_arrow(uuid) to authenticated;
comment on table public.archer_training_participant_scorecard_shots is
 'Arrow impacts belonging to one automatically generated participant-and-course score sheet, separate from the Archer creator private personal scorecard.';
commit;
