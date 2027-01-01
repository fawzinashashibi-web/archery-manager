-- Organization-owned reusable Free Format libraries.
-- Each Organization has an isolated namespace; snapshots are validated by the
-- same strict validator used for Archer-owned templates.
begin;

create table public.organization_rule_templates (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  template_name text not null check (
    template_name=pg_catalog.btrim(template_name)
    and pg_catalog.char_length(template_name) between 1 and 120
  ),
  regulation text not null check (regulation in ('amical','fed-fftl','fed-ffta')),
  configuration_snapshot jsonb not null,
  created_by_account_id uuid not null references public.user_accounts(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_rule_templates_snapshot_object
    check (pg_catalog.jsonb_typeof(configuration_snapshot)='object'),
  constraint organization_rule_templates_snapshot_size
    check (pg_catalog.pg_column_size(configuration_snapshot)<=1048576),
  constraint organization_rule_templates_owner_name_unique
    unique(organization_id,template_name)
);
create index organization_rule_templates_owner_updated_idx
  on public.organization_rule_templates(organization_id,updated_at desc,id);
create trigger organization_rule_templates_set_updated_at
before update on public.organization_rule_templates
for each row execute function app_private.set_updated_at();
create trigger organization_rule_templates_snapshot_validate
before insert or update of configuration_snapshot
on public.organization_rule_templates
for each row execute function public.validate_archer_training_rule_template_snapshot();

alter table public.organization_rule_templates enable row level security;
alter table public.organization_rule_templates force row level security;
revoke all on table public.organization_rule_templates from public,anon,authenticated,service_role;

create function public.list_organization_rule_templates(p_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active')
    or not exists(select 1 from public.organizations o where o.id=p_organization_id and o.verification_status='verified')
    or not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Presidential authority in a verified Organization is required' using errcode='42501';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',t.id,'template_name',t.template_name,'regulation',t.regulation,
    'configuration_snapshot',t.configuration_snapshot,
    'created_at',t.created_at,'updated_at',t.updated_at
  ) order by t.updated_at desc,t.id),'[]'::jsonb)
  into v_result from public.organization_rule_templates t
  where t.organization_id=p_organization_id;
  return v_result;
end;
$$;

create function public.save_organization_rule_template(
  p_organization_id uuid,p_template_name text,p_regulation text,
  p_configuration_snapshot jsonb,p_template_id uuid default null
) returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_name text:=pg_catalog.btrim(coalesce(p_template_name,''));
  v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if pg_catalog.char_length(v_name) not between 1 and 120
    or p_regulation not in ('amical','fed-fftl','fed-ffta')
    or p_configuration_snapshot is null
    or pg_catalog.jsonb_typeof(p_configuration_snapshot)<>'object'
    or pg_catalog.pg_column_size(p_configuration_snapshot)>1048576 then
    raise exception 'Invalid Organization rule template' using errcode='22023';
  end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active')
    or not exists(select 1 from public.organizations o where o.id=p_organization_id and o.verification_status='verified')
    or not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Presidential authority in a verified Organization is required' using errcode='42501';
  end if;
  if p_template_id is null then
    if (select count(*) from public.organization_rule_templates t where t.organization_id=p_organization_id)>=50 then
      raise exception 'The Organization rule template limit has been reached' using errcode='22023';
    end if;
    insert into public.organization_rule_templates(
      organization_id,template_name,regulation,configuration_snapshot,created_by_account_id
    ) values(p_organization_id,v_name,p_regulation,p_configuration_snapshot,v_actor)
    returning id into v_id;
  else
    update public.organization_rule_templates t set
      template_name=v_name,regulation=p_regulation,
      configuration_snapshot=p_configuration_snapshot,updated_at=pg_catalog.clock_timestamp()
    where t.id=p_template_id and t.organization_id=p_organization_id
    returning t.id into v_id;
    if v_id is null then raise exception 'Organization rule template not found' using errcode='42501'; end if;
  end if;
  perform app_private.write_audit_event(v_actor,
    case when p_template_id is null then 'organization.rule_template.created' else 'organization.rule_template.updated' end,
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('template_id',v_id,'template_name',v_name),null);
  return v_id;
end;
$$;

create function public.delete_organization_rule_template(p_organization_id uuid,p_template_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_deleted integer;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active')
    or not exists(select 1 from public.organizations o where o.id=p_organization_id and o.verification_status='verified')
    or not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Presidential authority in a verified Organization is required' using errcode='42501';
  end if;
  delete from public.organization_rule_templates t
    where t.id=p_template_id and t.organization_id=p_organization_id;
  get diagnostics v_deleted=row_count;
  if v_deleted=0 then raise exception 'Organization rule template not found' using errcode='42501'; end if;
  perform app_private.write_audit_event(v_actor,'organization.rule_template.deleted',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('template_id',p_template_id),null);
  return true;
end;
$$;

revoke all on function public.list_organization_rule_templates(uuid) from public,anon,authenticated,service_role;
revoke all on function public.save_organization_rule_template(uuid,text,text,jsonb,uuid) from public,anon,authenticated,service_role;
revoke all on function public.delete_organization_rule_template(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_organization_rule_templates(uuid) to authenticated;
grant execute on function public.save_organization_rule_template(uuid,text,text,jsonb,uuid) to authenticated;
grant execute on function public.delete_organization_rule_template(uuid,uuid) to authenticated;

comment on table public.organization_rule_templates is
  'Reusable Free Format rule templates owned by one Organization. Never visible in Archer or another Organization library; activity course snapshots are independent.';
commit;
