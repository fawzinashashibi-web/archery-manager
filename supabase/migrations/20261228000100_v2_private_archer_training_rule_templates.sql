begin;

-- Personal reusable rule templates. Course snapshots remain independent and immutable.
create table public.archer_training_rule_templates (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  account_id uuid not null references public.user_accounts(id) on delete cascade,
  template_name text not null check (
    template_name=pg_catalog.btrim(template_name)
    and pg_catalog.char_length(template_name) between 1 and 120
  ),
  regulation text not null check (regulation in ('amical','fed-fftl','fed-ffta')),
  configuration_snapshot jsonb not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint archer_training_rule_templates_snapshot_object
    check (pg_catalog.jsonb_typeof(configuration_snapshot)='object'),
  constraint archer_training_rule_templates_snapshot_size
    check (pg_catalog.pg_column_size(configuration_snapshot)<=1048576),
  constraint archer_training_rule_templates_owner_name_unique
    unique(account_id,template_name)
);

create index archer_training_rule_templates_owner_updated_idx
  on public.archer_training_rule_templates(account_id,updated_at desc,id);
alter table public.archer_training_rule_templates enable row level security;
alter table public.archer_training_rule_templates force row level security;
revoke all on table public.archer_training_rule_templates from public,anon,authenticated,service_role;

create function public.list_my_archer_training_rule_templates()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_status public.user_account_status;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',t.id,'template_name',t.template_name,'regulation',t.regulation,
    'configuration_snapshot',t.configuration_snapshot,
    'created_at',t.created_at,'updated_at',t.updated_at
  ) order by t.updated_at desc,t.id),'[]'::jsonb)
  into v_result from public.archer_training_rule_templates t where t.account_id=v_actor;
  return v_result;
end;
$$;

create function public.save_my_archer_training_rule_template(
  p_template_name text,p_regulation text,p_configuration_snapshot jsonb,p_template_id uuid default null
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_status public.user_account_status;
  v_name text:=pg_catalog.btrim(coalesce(p_template_name,''));
  v_id uuid;
  v_config jsonb;
  v_formats jsonb;
  v_categories jsonb;
  v_zones jsonb;
  v_rules jsonb;
  v_types jsonb;
  v_target_configs jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if pg_catalog.char_length(v_name) not between 1 and 120
    or p_regulation not in ('amical','fed-fftl','fed-ffta')
    or p_configuration_snapshot is null
    or pg_catalog.jsonb_typeof(p_configuration_snapshot)<>'object'
    or pg_catalog.pg_column_size(p_configuration_snapshot)>1048576 then
    raise exception 'Invalid personal rule template' using errcode='22023';
  end if;
  v_config:=p_configuration_snapshot->'configuration';
  if pg_catalog.jsonb_typeof(v_config)<>'object' then
    raise exception 'A rule template configuration is required' using errcode='22023';
  end if;
  v_formats:=v_config->'shootingFormats';
  v_categories:=v_config->'categories';
  v_zones:=v_config->'targetZones';
  v_rules:=v_config->'scoringRules';
  v_types:=v_config->'targetTypes';
  v_target_configs:=v_config->'targetConfigurations';

  if coalesce(pg_catalog.jsonb_typeof(v_formats),'')<>'array'
    or pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_formats)='array' then v_formats else '[]'::jsonb end)<1
    or coalesce(pg_catalog.jsonb_typeof(v_categories),'')<>'array'
    or pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_categories)='array' then v_categories else '[]'::jsonb end)<1
    or coalesce(pg_catalog.jsonb_typeof(v_zones),'')<>'array'
    or pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_zones)='array' then v_zones else '[]'::jsonb end)<1
    or coalesce(pg_catalog.jsonb_typeof(v_rules),'')<>'array'
    or pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_rules)='array' then v_rules else '[]'::jsonb end)<1
    or coalesce(pg_catalog.jsonb_typeof(v_types),'')<>'array'
    or pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_types)='array' then v_types else '[]'::jsonb end)<1
    or coalesce(pg_catalog.jsonb_typeof(v_target_configs),'')<>'array'
    or pg_catalog.jsonb_array_length(case when pg_catalog.jsonb_typeof(v_target_configs)='array' then v_target_configs else '[]'::jsonb end)<1 then
    raise exception 'A rule template requires formats, categories, target types, configurations, zones and scoring rules' using errcode='22023';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(v_formats) f
    where pg_catalog.jsonb_typeof(f)<>'object' or coalesce(f->>'id','')=''
      or coalesce(f->>'name','')='' or coalesce(f->>'code','')=''
      or coalesce(f->>'scoreAggregation','') not in ('sum','first_hit')
      or coalesce((f->>'arrowsPerShootingUnit')::integer,0) not between 1 and 12) then
    raise exception 'A shooting format in the rule template is invalid' using errcode='22023';
  end if;

  if exists(select 1 from pg_catalog.jsonb_array_elements(v_categories) c
    where pg_catalog.jsonb_typeof(c)<>'object' or coalesce(c->>'id','')='' or coalesce(c->>'name','')='') then
    raise exception 'A category in the rule template is invalid' using errcode='22023';
  end if;
  if exists(select 1 from pg_catalog.jsonb_array_elements(v_types) tt
    where pg_catalog.jsonb_typeof(tt)<>'object' or coalesce(tt->>'id','')=''
      or coalesce(tt->>'code','')='' or coalesce(tt->>'name','')=''
      or coalesce(tt->>'category','') not in ('3d','paper','other')) then
    raise exception 'A target type in the rule template is invalid' using errcode='22023';
  end if;
  if exists(select 1 from pg_catalog.jsonb_array_elements(v_target_configs) tc
    where pg_catalog.jsonb_typeof(tc)<>'object' or coalesce(tc->>'id','')=''
      or coalesce(tc->>'targetTypeId','')='' or coalesce(tc->>'code','')=''
      or coalesce(tc->>'name','')=''
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_types) tt where tt->>'id'=tc->>'targetTypeId')) then
    raise exception 'A target configuration in the rule template is invalid' using errcode='22023';
  end if;
  if exists(select 1 from pg_catalog.jsonb_array_elements(v_zones) z
    where pg_catalog.jsonb_typeof(z)<>'object' or coalesce(z->>'id','')=''
      or coalesce(z->>'code','')='' or coalesce(z->>'name','')=''
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_types) tt where tt->>'id'=z->>'targetTypeId')) then
    raise exception 'A target zone in the rule template is invalid' using errcode='22023';
  end if;
  if exists(select 1 from pg_catalog.jsonb_array_elements(v_rules) r
    where pg_catalog.jsonb_typeof(r)<>'object' or coalesce(r->>'categoryId','')=''
      or coalesce(r->>'targetTypeId','')='' or coalesce(r->>'targetZoneId','')=''
      or r->'points' is null or pg_catalog.jsonb_typeof(r->'points')<>'number'
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_categories) c where c->>'id'=r->>'categoryId')
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_types) tt where tt->>'id'=r->>'targetTypeId')
      or not exists(select 1 from pg_catalog.jsonb_array_elements(v_zones) z where z->>'id'=r->>'targetZoneId')) then
    raise exception 'A scoring rule in the rule template is invalid' using errcode='22023';
  end if;

  if p_template_id is null then
    if (select count(*) from public.archer_training_rule_templates t where t.account_id=v_actor)>=50 then
      raise exception 'The personal rule template limit has been reached' using errcode='22023';
    end if;
    insert into public.archer_training_rule_templates(account_id,template_name,regulation,configuration_snapshot)
    values(v_actor,v_name,p_regulation,p_configuration_snapshot) returning id into v_id;
  else
    update public.archer_training_rule_templates t
      set template_name=v_name,regulation=p_regulation,
          configuration_snapshot=p_configuration_snapshot,updated_at=pg_catalog.clock_timestamp()
      where t.id=p_template_id and t.account_id=v_actor returning t.id into v_id;
    if v_id is null then raise exception 'Rule template not found' using errcode='42501'; end if;
  end if;
  return v_id;
end;
$$;

create function public.delete_my_archer_training_rule_template(p_template_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_status public.user_account_status;
  v_deleted integer;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  delete from public.archer_training_rule_templates t where t.id=p_template_id and t.account_id=v_actor;
  get diagnostics v_deleted=row_count;
  if v_deleted=0 then raise exception 'Rule template not found' using errcode='42501'; end if;
  return true;
end;
$$;

revoke all on function public.list_my_archer_training_rule_templates() from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_training_rule_template(text,text,jsonb,uuid) from public,anon,authenticated,service_role;
revoke all on function public.delete_my_archer_training_rule_template(uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_my_archer_training_rule_templates() to authenticated;
grant execute on function public.save_my_archer_training_rule_template(text,text,jsonb,uuid) to authenticated;
grant execute on function public.delete_my_archer_training_rule_template(uuid) to authenticated;
comment on table public.archer_training_rule_templates is
  'Private reusable rule templates owned by one active Archer account. Course snapshots remain immutable and independent.';
commit;
