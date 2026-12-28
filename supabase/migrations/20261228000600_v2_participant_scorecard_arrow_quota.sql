-- Enforce the frozen shooting-format arrow quota for participant score sheets.
begin;

create function app_private.enforce_participant_scorecard_arrow_quota()
returns trigger language plpgsql security definer set search_path=''
as $$
declare
 v_snapshot jsonb;
 v_target jsonb;
 v_format jsonb;
 v_target_config jsonb;
 v_distribution jsonb;
 v_override integer;
 v_unit_count integer;
 v_quota integer;
 v_candidate text;
 v_distribution_quota integer;
begin
 select c.configuration_snapshot into v_snapshot
 from public.archer_training_participant_scorecards sc
 join public.archer_training_courses c on c.id=sc.course_id and c.account_id=sc.owner_account_id
 where sc.id=new.scorecard_id;
 if v_snapshot is null then
  raise exception 'Participant score sheet course snapshot not found' using errcode='42501';
 end if;

 select item.value into v_target
 from pg_catalog.jsonb_array_elements(coalesce(v_snapshot->'targets','[]'::jsonb)) item(value)
 where item.value->'target'->>'id'=new.target_id::text;
 if v_target is null then
  raise exception 'Target is absent from the frozen course snapshot' using errcode='22023';
 end if;

 select item.value into v_format
 from pg_catalog.jsonb_array_elements(coalesce(v_snapshot->'rulesetSnapshot'->'configuration'->'shootingFormats','[]'::jsonb)) item(value)
 where item.value->>'id'=v_snapshot->'course'->>'shootingFormatId'
 limit 1;
 if v_format is null then
  raise exception 'Shooting format is absent from the frozen course snapshot' using errcode='22023';
 end if;

 select item.value->'configuration' into v_target_config
 from pg_catalog.jsonb_array_elements(coalesce(v_target->'shootingConfigurations','[]'::jsonb)) item(value)
 where item.value->'configuration'->>'shootingFormatId'=v_format->>'id'
 limit 1;

 if v_target->'target'->>'kind'='simple' then
  v_unit_count:=greatest(pg_catalog.jsonb_array_length(coalesce(v_target->'positions','[]'::jsonb)),1);
 else
  select greatest(coalesce(sum(greatest((
   select count(*)::integer
   from pg_catalog.jsonb_array_elements(coalesce(v_target->'componentPositions','[]'::jsonb)) lane(value)
   where lane.value->>'targetComponentId'=component.value->'component'->>'id'
  ),1)),0),1)
  into v_unit_count
  from pg_catalog.jsonb_array_elements(coalesce(v_target->'components','[]'::jsonb)) component(value);
 end if;

 if v_target->'target'->>'kind'='composite' and new.target_component_id is not null and new.target_position_id is not null then
  select nullif(lane.value->>'arrowsAllowed','')::integer into v_override
  from pg_catalog.jsonb_array_elements(coalesce(v_target->'componentPositions','[]'::jsonb)) lane(value)
  where lane.value->>'targetComponentId'=new.target_component_id::text
    and lane.value->>'targetPositionId'=new.target_position_id::text
    and lane.value ? 'arrowsAllowed'
  limit 1;
 end if;
 if v_override is null then
  v_override:=nullif(v_target_config->>'arrowsAllowed','')::integer;
 end if;

 if v_override is not null then
  v_quota:=v_override;
 else
  v_distribution:=v_format->'additionalRules'->'shootingUnitArrowDistribution';
  v_candidate:=case when v_unit_count<=1 then v_distribution->>'singleUnit' else v_distribution->>'multipleUnits' end;
  if v_candidate ~ '^[0-9]+
   v_quota:=case when v_unit_count<=1 then 3 else 1 end;
  elsif v_format->>'code' in ('TWO_SHOOT','TWO_SHOOT_FFTL','TWO_SHOOT_FFTA')
    or coalesce(v_format->>'name','') like 'Two-shoot%' then
   v_quota:=case when v_unit_count<=1 then 2 else 1 end;
  else
   v_quota:=nullif(v_format->>'arrowsPerShootingUnit','')::integer;
  end if;
 end if;

 if v_quota is null or v_quota<1 then
  raise exception 'The frozen shooting format has no valid arrow quota for this scoring unit' using errcode='22023';
 end if;
 if new.shot_number>v_quota then
  raise exception 'Arrow number % exceeds the quota of % for this scoring unit',new.shot_number,v_quota using errcode='22023';
 end if;
 return new;
end;
$$;

revoke all on function app_private.enforce_participant_scorecard_arrow_quota() from public,anon,authenticated;
create trigger archer_training_participant_shots_enforce_arrow_quota
before insert or update on public.archer_training_participant_scorecard_shots
for each row execute function app_private.enforce_participant_scorecard_arrow_quota();

commit;
 then
   v_distribution_quota:=v_candidate::integer;
  end if;
  if coalesce(v_distribution_quota,0)>0 then
   v_quota:=v_distribution_quota;
  elsif v_format->>'code'='IFAA_ANIMAL_ROUND' or v_format->>'name' in ('IFAA Animal Round','Animal Round') then
   v_quota:=case when v_unit_count<=1 then 3 else 1 end;
  elsif v_format->>'code' in ('TWO_SHOOT','TWO_SHOOT_FFTL','TWO_SHOOT_FFTA')
    or coalesce(v_format->>'name','') like 'Two-shoot%' then
   v_quota:=case when v_unit_count<=1 then 2 else 1 end;
  else
   v_quota:=nullif(v_format->>'arrowsPerShootingUnit','')::integer;
  end if;
 end if;

 if v_quota is null or v_quota<1 then
  raise exception 'The frozen shooting format has no valid arrow quota for this scoring unit' using errcode='22023';
 end if;
 if new.shot_number>v_quota then
  raise exception 'Arrow number % exceeds the quota of % for this scoring unit',new.shot_number,v_quota using errcode='22023';
 end if;
 return new;
end;
$$;

revoke all on function app_private.enforce_participant_scorecard_arrow_quota() from public,anon,authenticated;
create trigger archer_training_participant_shots_enforce_arrow_quota
before insert or update on public.archer_training_participant_scorecard_shots
for each row execute function app_private.enforce_participant_scorecard_arrow_quota();

commit;
