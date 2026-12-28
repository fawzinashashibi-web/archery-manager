begin;

-- Keep database validation aligned with the Archer application's runtime validator.
-- This trigger also protects future write paths that may bypass the current RPC.
create function public.validate_archer_training_rule_template_snapshot()
returns trigger
language plpgsql
set search_path=''
as $$
declare
  v_config jsonb:=new.configuration_snapshot->'configuration';
  v_formats jsonb;
  v_categories jsonb;
  v_types jsonb;
  v_target_configs jsonb;
  v_zones jsonb;
  v_rules jsonb;
  v_item jsonb;
  v_override jsonb;
begin
  if coalesce(pg_catalog.jsonb_typeof(new.configuration_snapshot),'')<>'object'
    or coalesce(pg_catalog.jsonb_typeof(v_config),'')<>'object' then
    raise exception 'A rule template configuration is required' using errcode='22023';
  end if;

  v_formats:=v_config->'shootingFormats';
  v_categories:=v_config->'categories';
  v_types:=v_config->'targetTypes';
  v_target_configs:=v_config->'targetConfigurations';
  v_zones:=v_config->'targetZones';
  v_rules:=v_config->'scoringRules';

  if coalesce(pg_catalog.jsonb_typeof(v_formats),'')<>'array'
    or coalesce(pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_formats)='array' then v_formats else '[]'::jsonb end),0)<1
    or coalesce(pg_catalog.jsonb_typeof(v_categories),'')<>'array'
    or coalesce(pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_categories)='array' then v_categories else '[]'::jsonb end),0)<1
    or coalesce(pg_catalog.jsonb_typeof(v_types),'')<>'array'
    or coalesce(pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_types)='array' then v_types else '[]'::jsonb end),0)<1
    or coalesce(pg_catalog.jsonb_typeof(v_target_configs),'')<>'array'
    or coalesce(pg_catalog.jsonb_typeof(v_zones),'')<>'array'
    or coalesce(pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_zones)='array' then v_zones else '[]'::jsonb end),0)<1
    or coalesce(pg_catalog.jsonb_typeof(v_rules),'')<>'array' then
    raise exception 'The rule template snapshot has invalid collections' using errcode='22023';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(v_categories) x
    where pg_catalog.jsonb_typeof(x)<>'object'
      or pg_catalog.btrim(coalesce(x->>'id',''))=''
      or pg_catalog.btrim(coalesce(x->>'name',''))=''
      or (x ? 'code' and pg_catalog.btrim(coalesce(x->>'code',''))=''))
    or exists(select 1 from pg_catalog.jsonb_array_elements(v_categories) x
      group by x->>'id' having pg_catalog.count(*)>1) then
    raise exception 'A category in the rule template is invalid' using errcode='22023';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(v_types) x
    where pg_catalog.jsonb_typeof(x)<>'object'
      or pg_catalog.btrim(coalesce(x->>'id',''))=''
      or pg_catalog.btrim(coalesce(x->>'code',''))=''
      or pg_catalog.btrim(coalesce(x->>'name',''))=''
      or coalesce(x->>'category','') not in ('3d','paper','other'))
    or exists(select 1 from pg_catalog.jsonb_array_elements(v_types) x
      group by x->>'id' having pg_catalog.count(*)>1) then
    raise exception 'A target type in the rule template is invalid' using errcode='22023';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(v_target_configs) x
    where pg_catalog.jsonb_typeof(x)<>'object'
      or pg_catalog.btrim(coalesce(x->>'id',''))=''
      or pg_catalog.btrim(coalesce(x->>'code',''))=''
      or pg_catalog.btrim(coalesce(x->>'name',''))=''
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_types) t where t->>'id'=x->>'targetTypeId'))
    or exists(select 1 from pg_catalog.jsonb_array_elements(v_target_configs) x
      group by x->>'id' having pg_catalog.count(*)>1) then
    raise exception 'A target configuration in the rule template is invalid' using errcode='22023';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(v_zones) x
    where pg_catalog.jsonb_typeof(x)<>'object'
      or pg_catalog.btrim(coalesce(x->>'id',''))=''
      or pg_catalog.btrim(coalesce(x->>'code',''))=''
      or pg_catalog.btrim(coalesce(x->>'name',''))=''
      or coalesce(pg_catalog.jsonb_typeof(x->'isSpot'),'')<>'boolean'
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_types) t where t->>'id'=x->>'targetTypeId'))
    or exists(select 1 from pg_catalog.jsonb_array_elements(v_zones) x
      group by x->>'id' having pg_catalog.count(*)>1) then
    raise exception 'A target zone in the rule template is invalid' using errcode='22023';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(v_rules) x
    where pg_catalog.jsonb_typeof(x)<>'object'
      or pg_catalog.btrim(coalesce(x->>'id',''))=''
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_categories) c where c->>'id'=x->>'categoryId')
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_types) t where t->>'id'=x->>'targetTypeId')
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_zones) z
        where z->>'id'=x->>'targetZoneId' and z->>'targetTypeId'=x->>'targetTypeId')
      or coalesce(x->>'result','') not in ('hit','miss')
      or coalesce(pg_catalog.jsonb_typeof(x->'points'),'')<>'number'
      or case when pg_catalog.jsonb_typeof(x->'points')='number' then (x->>'points')::numeric<0 else false end)
    or exists(select 1 from pg_catalog.jsonb_array_elements(v_rules) x
      group by x->>'id' having pg_catalog.count(*)>1) then
    raise exception 'A scoring rule in the rule template is invalid' using errcode='22023';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(v_formats) x
    where pg_catalog.jsonb_typeof(x)<>'object'
      or pg_catalog.btrim(coalesce(x->>'id',''))=''
      or pg_catalog.btrim(coalesce(x->>'code',''))=''
      or pg_catalog.btrim(coalesce(x->>'name',''))=''
      or coalesce(pg_catalog.jsonb_typeof(x->'arrowsPerShootingUnit'),'')<>'number'
      or case when pg_catalog.jsonb_typeof(x->'arrowsPerShootingUnit')='number' then (x->>'arrowsPerShootingUnit')::numeric not between 1 and 12 else false end
      or case when pg_catalog.jsonb_typeof(x->'arrowsPerShootingUnit')='number' then (x->>'arrowsPerShootingUnit')::numeric<>pg_catalog.trunc((x->>'arrowsPerShootingUnit')::numeric) else false end
      or coalesce(x->>'arrowsMode','') not in ('fixed','up_to')
      or coalesce(pg_catalog.jsonb_typeof(x->'stopAfterScoringHit'),'')<>'boolean'
      or coalesce(x->>'scoreAggregation','') not in ('sum','first_hit')
      or coalesce(pg_catalog.jsonb_typeof(x->'spotCounting'),'')<>'object'
      or coalesce(pg_catalog.jsonb_typeof(x->'spotCounting'->'enabled'),'')<>'boolean'
      or (x ? 'arrowScoringOverrides' and pg_catalog.jsonb_typeof(x->'arrowScoringOverrides')<>'array'))
    or exists(select 1 from pg_catalog.jsonb_array_elements(v_formats) x
      group by x->>'id' having pg_catalog.count(*)>1) then
    raise exception 'A shooting format in the rule template is invalid' using errcode='22023';
  end if;

  for v_item in select value from pg_catalog.jsonb_array_elements(v_formats)
  loop
    for v_override in
      select value from pg_catalog.jsonb_array_elements(coalesce(v_item->'arrowScoringOverrides','[]'::jsonb))
    loop
      if pg_catalog.jsonb_typeof(v_override)<>'object'
        or coalesce(pg_catalog.jsonb_typeof(v_override->'shotNumber'),'')<>'number'
        or case when pg_catalog.jsonb_typeof(v_override->'shotNumber')='number' then (v_override->>'shotNumber')::numeric not between 1 and 12 else false end
        or case when pg_catalog.jsonb_typeof(v_override->'shotNumber')='number' then (v_override->>'shotNumber')::numeric<>pg_catalog.trunc((v_override->>'shotNumber')::numeric) else false end
        or not exists(select 1 from pg_catalog.jsonb_array_elements(v_zones) z where z->>'id'=v_override->>'targetZoneId')
        or coalesce(pg_catalog.jsonb_typeof(v_override->'points'),'')<>'number'
        or case when pg_catalog.jsonb_typeof(v_override->'points')='number' then (v_override->>'points')::numeric<0 else false end then
        raise exception 'An arrow scoring override in the rule template is invalid' using errcode='22023';
      end if;
    end loop;
  end loop;

  return new;
end;
$$;

create trigger archer_training_rule_templates_snapshot_validate
before insert or update of configuration_snapshot
on public.archer_training_rule_templates
for each row execute function public.validate_archer_training_rule_template_snapshot();

revoke all on function public.validate_archer_training_rule_template_snapshot() from public,anon,authenticated,service_role;

commit;
