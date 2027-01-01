-- Store arrow impacts against immutable target/component/lane identifiers.
begin;
alter table public.archer_training_scorecard_shots
  add column target_id uuid,
  add column target_component_id uuid,
  add column target_position_id uuid,
  add column hit_zone_id uuid;

alter table public.archer_training_scorecard_shots
  drop constraint if exists archer_training_scorecard_unique_arrow;

create unique index archer_training_scorecard_unique_lane_arrow
  on public.archer_training_scorecard_shots(
    session_id,target_id,
    coalesce(target_component_id,'00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(target_position_id,'00000000-0000-0000-0000-000000000000'::uuid),
    shot_number
  );

create or replace function public.get_my_archer_training_scorecard(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;v_session uuid;v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 select s.id into v_session from public.archer_training_sessions s where s.id=$1 and s.account_id=v_actor;
 if v_session is null then raise exception 'Training session not found' using errcode='42501'; end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',m.id,'target_number',m.target_number,'shot_number',m.shot_number,
  'target_id',m.target_id,'target_component_id',m.target_component_id,
  'target_position_id',m.target_position_id,'hit_zone_id',m.hit_zone_id,
  'result',m.result,'zone_code',m.zone_code,'points',m.points,'is_spot',m.is_spot,
  'created_at',m.created_at,'updated_at',m.updated_at
 ) order by m.target_number,m.target_id,m.target_component_id,m.target_position_id,m.shot_number),'[]'::jsonb)
 into v_result from public.archer_training_scorecard_shots m
 where m.session_id=v_session and m.account_id=v_actor;
 return v_result;
end;
$$;

create function public.save_my_archer_training_arrow(
 p_session_id uuid,p_target_number integer,p_target_id uuid,
 p_target_component_id uuid,p_target_position_id uuid,
 p_shot_number integer,p_result text,p_hit_zone_id uuid,
 p_zone_code text,p_is_spot boolean
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;v_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if p_session_id is null or p_target_number is null or p_target_number not between 1 and 1000 or p_target_id is null
  or p_shot_number is null or p_shot_number not between 1 and 20 or p_result is null or p_result not in ('hit','miss','not_shot') or p_is_spot is null
  or (p_result='hit' and (p_hit_zone_id is null or p_zone_code is null or pg_catalog.char_length(pg_catalog.btrim(p_zone_code)) not between 1 and 40))
  or (p_result in ('miss','not_shot') and (p_hit_zone_id is not null or p_zone_code is not null or p_is_spot)) then
  raise exception 'Invalid arrow impact' using errcode='22023';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 -- The identifiers must resolve inside one of this session's immutable course snapshots.
 if not exists(
  select 1
  from public.archer_training_courses c
  cross join lateral pg_catalog.jsonb_array_elements(c.configuration_snapshot->'targets') t
  where c.session_id=p_session_id and c.account_id=v_actor
   and t->'target'->>'id'=p_target_id::text
   and t->'target'->>'number'=p_target_number::text
   and (
    (t->'target'->>'kind'='simple' and p_target_component_id is null
      and (p_target_position_id is null or exists(
       select 1 from pg_catalog.jsonb_array_elements(t->'positions') pos
       where pos->>'id'=p_target_position_id::text
      )))
    or
    (t->'target'->>'kind'='composite' and p_target_component_id is not null
      and p_target_position_id is not null
      and exists(select 1 from pg_catalog.jsonb_array_elements(t->'components') comp
       where comp->'component'->>'id'=p_target_component_id::text)
      and exists(select 1 from pg_catalog.jsonb_array_elements(t->'componentPositions') lane
       where lane->>'targetComponentId'=p_target_component_id::text
        and lane->>'targetPositionId'=p_target_position_id::text))
   )
   and (
    p_result<>'hit' or exists(
     select 1 from pg_catalog.jsonb_array_elements(c.configuration_snapshot->'rulesetSnapshot'->'configuration'->'targetZones') z
     where z->>'id'=p_hit_zone_id::text and z->>'code'=pg_catalog.btrim(p_zone_code)
      and (
       (t->'target'->>'kind'='simple' and z->>'targetTypeId'=t->'target'->>'targetTypeId')
       or (t->'target'->>'kind'='composite' and exists(
        select 1 from pg_catalog.jsonb_array_elements(t->'components') comp
        where comp->'component'->>'id'=p_target_component_id::text
         and comp->'component'->>'targetTypeId'=z->>'targetTypeId'
       ))
      )
      and p_is_spot=(coalesce((z->>'isSpot')='true',false) or pg_catalog.upper(z->>'code')='SPOT')
    )
   )
 ) then
  raise exception 'Arrow impact does not match the saved course snapshot' using errcode='22023';
 end if;
 insert into public.archer_training_scorecard_shots(
  account_id,session_id,target_number,target_id,target_component_id,target_position_id,
  shot_number,result,zone_code,hit_zone_id,points,is_spot
 ) values (
  v_actor,p_session_id,p_target_number,p_target_id,p_target_component_id,p_target_position_id,
  p_shot_number,p_result,nullif(pg_catalog.btrim(p_zone_code),''),p_hit_zone_id,0,p_is_spot
 )
 on conflict(session_id,target_id,
  (coalesce(target_component_id,'00000000-0000-0000-0000-000000000000'::uuid)),
  (coalesce(target_position_id,'00000000-0000-0000-0000-000000000000'::uuid)),shot_number)
 do update set result=excluded.result,zone_code=excluded.zone_code,hit_zone_id=excluded.hit_zone_id,
  points=0,is_spot=excluded.is_spot,updated_at=pg_catalog.now()
 returning id into v_id;
 perform app_private.refresh_archer_training_score_summary(p_session_id,v_actor);
 return v_id;
end;
$$;
revoke all on function public.save_my_archer_training_scorecard_shot(uuid,integer,integer,text,text,integer,boolean) from authenticated;
revoke all on function public.save_my_archer_training_arrow(uuid,integer,uuid,uuid,uuid,integer,text,uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_my_archer_training_arrow(uuid,integer,uuid,uuid,uuid,integer,text,uuid,text,boolean) to authenticated;
comment on function public.save_my_archer_training_arrow(uuid,integer,uuid,uuid,uuid,integer,text,uuid,text,boolean) is
 'Stores one private arrow impact against the immutable target, component, lane and scoring-zone identifiers. The application recomputes the authoritative summary with the V1 scoring engine.';
commit;
