-- Scoring-zone identifiers are domain string IDs, not necessarily UUIDs.
-- Store and accept them as text so standard and custom formats can save impacts.
begin;

alter table public.archer_training_participant_scorecard_shots
 alter column hit_zone_id type text using hit_zone_id::text;

drop function if exists public.save_my_archer_training_participant_arrow(uuid,integer,uuid,uuid,uuid,integer,text,uuid,text,boolean);

create or replace function public.save_my_archer_training_participant_arrow(
 p_scorecard_id uuid,p_target_number integer,p_target_id uuid,
 p_target_component_id uuid,p_target_position_id uuid,
 p_shot_number integer,p_result text,p_hit_zone_id text,p_zone_code text,p_is_spot boolean
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_session uuid;
 v_snapshot jsonb;
 v_format_id text;
 v_format jsonb;
 v_target jsonb;
 v_target_type_id text;
 v_id uuid;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;

 select sc.session_id,c.configuration_snapshot into v_session,v_snapshot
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

 v_format_id:=v_snapshot->'course'->>'shootingFormatId';
 select f into v_format
 from pg_catalog.jsonb_array_elements(v_snapshot->'rulesetSnapshot'->'configuration'->'shootingFormats') f
 where f->>'id'=v_format_id limit 1;

 select t into v_target
 from pg_catalog.jsonb_array_elements(v_snapshot->'targets') t
 where t->'target'->>'id'=p_target_id::text and t->'target'->>'number'=p_target_number::text
 limit 1;
 if v_target is null then raise exception 'Target does not belong to the saved course' using errcode='22023'; end if;

 if p_is_spot and not (
  coalesce((v_format->'spotCounting'->>'enabled')::boolean,false)
  or exists(
   select 1 from pg_catalog.jsonb_array_elements(v_target->'shootingConfigurations') sc
   where sc->'configuration'->>'shootingFormatId'=v_format_id
    and coalesce((sc->'configuration'->'spotCounting'->>'enabled')::boolean,false)
  )
 ) then
  raise exception 'Spot counting is disabled for this target' using errcode='22023';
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

 delete from public.archer_training_participant_scorecard_targets
 where scorecard_id=p_scorecard_id and target_id=p_target_id;

 return v_id;
end;
$$;


revoke all on function public.save_my_archer_training_participant_arrow(uuid,integer,uuid,uuid,uuid,integer,text,text,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.save_my_archer_training_participant_arrow(uuid,integer,uuid,uuid,uuid,integer,text,text,text,boolean) to authenticated;



revoke all on function public.save_my_archer_training_animal_round_sequence(uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_my_archer_training_animal_round_sequence(uuid,jsonb) to authenticated;


create or replace function public.save_my_archer_training_animal_round_sequence(
 p_scorecard_id uuid,
 p_marks jsonb
)
returns integer
language plpgsql
security definer
set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_snapshot jsonb;
 v_format_id text;
 v_format jsonb;
 v_target jsonb;
 v_target_id uuid;
 v_target_number integer;
 v_target_kind text;
 v_mark jsonb;
 v_component_id uuid;
 v_position_id uuid;
 v_shot_number integer;
 v_result text;
 v_zone_id text;
 v_zone_code text;
 v_is_spot boolean;
 v_zone jsonb;
 v_target_type_id text;
 v_count integer;
 v_saved integer:=0;
begin
 if v_actor is null or not exists(
  select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
 ) then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;

 select c.configuration_snapshot into v_snapshot
 from public.archer_training_participant_scorecards sc
 join public.archer_training_courses c
  on c.id=sc.course_id and c.session_id=sc.session_id and c.account_id=sc.owner_account_id
 where sc.id=p_scorecard_id and sc.owner_account_id=v_actor;

 if v_snapshot is null then
  raise exception 'Training score sheet not found' using errcode='42501';
 end if;

 v_format_id:=v_snapshot->'course'->>'shootingFormatId';
 select f into v_format
 from pg_catalog.jsonb_array_elements(v_snapshot->'rulesetSnapshot'->'configuration'->'shootingFormats') f
 where f->>'id'=v_format_id
 limit 1;

 if v_format is null or v_format->>'scoreAggregation'<>'first_hit' then
  raise exception 'The saved course is not an Animal Round sequence' using errcode='22023';
 end if;

 if p_marks is null or pg_catalog.jsonb_typeof(p_marks)<>'array'
  or pg_catalog.jsonb_array_length(p_marks)<1 or pg_catalog.jsonb_array_length(p_marks)>3 then
  raise exception 'An Animal Round sequence must contain between one and three arrows' using errcode='22023';
 end if;

 v_mark:=p_marks->0;
 v_target_id:=(v_mark->>'target_id')::uuid;
 v_target_number:=(v_mark->>'target_number')::integer;

 select t into v_target
 from pg_catalog.jsonb_array_elements(v_snapshot->'targets') t
 where t->'target'->>'id'=v_target_id::text
  and t->'target'->>'number'=v_target_number::text
 limit 1;

 if v_target is null then
  raise exception 'Animal Round target does not belong to the saved course' using errcode='22023';
 end if;
 v_target_kind:=v_target->'target'->>'kind';

 select pg_catalog.count(*) into v_count
 from (
  select distinct
   coalesce(m->>'target_component_id','') as component_id,
   coalesce(m->>'target_position_id','') as position_id,
   coalesce(m->>'shot_number','') as shot_number
  from pg_catalog.jsonb_array_elements(p_marks) m
 ) distinct_marks;
 if v_count<>pg_catalog.jsonb_array_length(p_marks) then
  raise exception 'Duplicate arrow in Animal Round sequence' using errcode='22023';
 end if;

 for v_mark in select value from pg_catalog.jsonb_array_elements(p_marks)
 loop
  if (v_mark->>'target_id')::uuid<>v_target_id
   or (v_mark->>'target_number')::integer<>v_target_number then
   raise exception 'All arrows must belong to the same Animal Round target' using errcode='22023';
  end if;

  v_component_id:=nullif(v_mark->>'target_component_id','')::uuid;
  v_position_id:=nullif(v_mark->>'target_position_id','')::uuid;
  v_shot_number:=(v_mark->>'shot_number')::integer;
  v_result:=v_mark->>'result';
  v_zone_id:=nullif(v_mark->>'hit_zone_id','');
  v_zone_code:=nullif(pg_catalog.btrim(v_mark->>'zone_code'),'');
  v_is_spot:=coalesce((v_mark->>'is_spot')::boolean,false);

  if v_shot_number not between 1 and 20 or v_result not in ('hit','miss')
   or (v_result='hit' and (v_zone_id is null or v_zone_code is null))
   or (v_result='miss' and (v_zone_id is not null or v_zone_code is not null or v_is_spot)) then
   raise exception 'Invalid arrow in Animal Round sequence' using errcode='22023';
  end if;

  if v_target_kind='simple' then
   if v_component_id is not null or
    (v_position_id is not null and not exists(
     select 1 from pg_catalog.jsonb_array_elements(v_target->'positions') p
     where p->>'id'=v_position_id::text
    )) then
    raise exception 'Invalid simple-target lane in Animal Round sequence' using errcode='22023';
   end if;
   v_target_type_id:=v_target->'target'->>'targetTypeId';
  elsif v_target_kind='composite' then
   if v_component_id is null or v_position_id is null
    or not exists(
     select 1 from pg_catalog.jsonb_array_elements(v_target->'components') c
     where c->'component'->>'id'=v_component_id::text
    )
    or (
     (v_position_id is not null and not exists(
      select 1 from pg_catalog.jsonb_array_elements(v_target->'componentPositions') cp
      where cp->>'targetComponentId'=v_component_id::text
       and cp->>'targetPositionId'=v_position_id::text
     ))
     or (v_position_id is null and exists(
      select 1 from pg_catalog.jsonb_array_elements(v_target->'componentPositions') cp
      where cp->>'targetComponentId'=v_component_id::text
     ))
    ) then
    raise exception 'Invalid composite-target lane in Animal Round sequence' using errcode='22023';
   end if;
   select c->'component'->>'targetTypeId' into v_target_type_id
   from pg_catalog.jsonb_array_elements(v_target->'components') c
   where c->'component'->>'id'=v_component_id::text
   limit 1;
  else
   raise exception 'Unsupported target kind in Animal Round sequence' using errcode='22023';
  end if;

  if v_is_spot and not (
   coalesce((v_format->'spotCounting'->>'enabled')::boolean,false)
   or exists(
    select 1 from pg_catalog.jsonb_array_elements(v_target->'shootingConfigurations') sc
    where sc->'configuration'->>'shootingFormatId'=v_format_id
     and coalesce((sc->'configuration'->'spotCounting'->>'enabled')::boolean,false)
   )
  ) then
   raise exception 'Spot counting is disabled for this Animal Round target' using errcode='22023';
  end if;

  if v_result='hit' then
   select z into v_zone
   from pg_catalog.jsonb_array_elements(v_snapshot->'rulesetSnapshot'->'configuration'->'targetZones') z
   where z->>'id'=v_zone_id::text
    and z->>'code'=v_zone_code
    and z->>'targetTypeId'=v_target_type_id
   limit 1;
   if v_zone is null then
    raise exception 'Arrow zone does not match the saved Animal Round rules' using errcode='22023';
   end if;
  end if;

  insert into public.archer_training_participant_scorecard_shots(
   scorecard_id,target_number,target_id,target_component_id,target_position_id,
   shot_number,result,hit_zone_id,zone_code,is_spot
  ) values(
   p_scorecard_id,v_target_number,v_target_id,v_component_id,v_position_id,
   v_shot_number,v_result,v_zone_id,v_zone_code,v_is_spot
  )
  on conflict(
   scorecard_id,target_id,
   (coalesce(target_component_id,'00000000-0000-0000-0000-000000000000'::uuid)),
   (coalesce(target_position_id,'00000000-0000-0000-0000-000000000000'::uuid)),
   shot_number
  ) do update set
   result=excluded.result,hit_zone_id=excluded.hit_zone_id,zone_code=excluded.zone_code,
   is_spot=excluded.is_spot,updated_at=pg_catalog.clock_timestamp();

  delete from public.archer_training_participant_scorecard_targets
  where scorecard_id=p_scorecard_id and target_id=v_target_id;

  v_saved:=v_saved+1;
 end loop;

 return v_saved;
end;
$$;



commit;commit;
