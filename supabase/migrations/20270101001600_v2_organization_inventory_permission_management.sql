-- Seed application-provided functional responsibilities and let the President grant inventory permissions.
begin;

create function app_private.seed_organization_functional_responsibilities()
returns trigger language plpgsql set search_path=''
as $$
begin
  insert into public.organization_functional_responsibilities
    (organization_id,title,description,responsibility_key,is_custom,status)
  values
    (new.id,'Président',null,'president',false,'active'),
    (new.id,'Vice-président',null,'vice_president',false,'active'),
    (new.id,'Secrétaire',null,'secretary',false,'active'),
    (new.id,'Trésorier',null,'treasurer',false,'active'),
    (new.id,'Secrétaire adjoint',null,'secretary_assistant',false,'active'),
    (new.id,'Trésorier adjoint',null,'treasurer_assistant',false,'active'),
    (new.id,'Responsable formation',null,'training_manager',false,'active'),
    (new.id,'Responsable terrain',null,'field_manager',false,'active'),
    (new.id,'Responsable événementiels et concours',null,'events_manager',false,'active'),
    (new.id,'Responsable communication',null,'communication_manager',false,'active'),
    (new.id,'Responsable informatique et plateforme',null,'it_manager',false,'active'),
    (new.id,'Responsable matériel archerie',null,'archery_equipment_manager',false,'active'),
    (new.id,'Responsable matériel atelier et travaux',null,'workshop_equipment_manager',false,'active')
  on conflict (organization_id,responsibility_key) where responsibility_key is not null do nothing;
  return new;
end;
$$;
revoke all on function app_private.seed_organization_functional_responsibilities() from public,anon,authenticated,service_role;

insert into public.organization_functional_responsibilities
  (organization_id,title,responsibility_key,is_custom,status)
select o.id,v.title,v.key,false,'active'
from public.organizations o
cross join (values
 ('Président','president'),
 ('Vice-président','vice_president'),
 ('Secrétaire','secretary'),
 ('Trésorier','treasurer'),
 ('Secrétaire adjoint','secretary_assistant'),
 ('Trésorier adjoint','treasurer_assistant'),
 ('Responsable formation','training_manager'),
 ('Responsable terrain','field_manager'),
 ('Responsable événementiels et concours','events_manager'),
 ('Responsable communication','communication_manager'),
 ('Responsable informatique et plateforme','it_manager'),
 ('Responsable matériel archerie','archery_equipment_manager'),
 ('Responsable matériel atelier et travaux','workshop_equipment_manager')
) as v(title,key)
on conflict (organization_id,responsibility_key) where responsibility_key is not null do nothing;

create trigger organizations_seed_functional_responsibilities
after insert on public.organizations
for each row execute function app_private.seed_organization_functional_responsibilities();

create function app_private.is_active_organization_president(p_organization_id uuid,p_account_id uuid)
returns boolean language sql stable security definer set search_path=''
as $func$
  select p_account_id is not null and exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id=u.id and m.organization_id=p_organization_id
      and m.status='active' and m.joined_on<=current_date
    join public.organization_office_assignments a
      on a.organization_id=m.organization_id and a.account_id=m.account_id
      and a.office_code='president' and a.status='active' and a.assigned_on<=current_date
    where u.id=p_account_id and u.status='active'
  );
$func$;
revoke all on function app_private.is_active_organization_president(uuid,uuid) from public,anon,authenticated,service_role;

create function public.get_organization_inventory_permission_settings(p_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not (
    app_private.is_active_organization_president(p_organization_id,auth.uid())
    or app_private.has_secretary_membership_admin_authority(p_organization_id,auth.uid())
  ) then
    raise exception 'Inventory permission settings access denied' using errcode='42501';
  end if;
  select pg_catalog.jsonb_build_object(
    'can_manage',app_private.is_active_organization_president(p_organization_id,auth.uid()),
    'responsibilities',coalesce(pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id',r.id,'title',r.title,'description',r.description,
        'is_custom',r.is_custom,'status',r.status,
        'permissions',coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'category',p.inventory_category,'level',p.permission_level
          ) order by p.inventory_category)
          from public.organization_inventory_responsibility_permissions p
          where p.organization_id=r.organization_id and p.responsibility_id=r.id
        ),'[]'::jsonb)
      ) order by r.is_custom,r.title
    ),'[]'::jsonb)
  ) into v_result
  from public.organization_functional_responsibilities r
  where r.organization_id=p_organization_id;
  return coalesce(v_result,pg_catalog.jsonb_build_object('can_manage',false,'responsibilities','[]'::jsonb));
end;
$$;

create function public.set_organization_inventory_responsibility_permission(
  p_organization_id uuid,p_responsibility_id uuid,p_inventory_category text,p_permission_level text
) returns boolean language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not app_private.is_active_organization_president(p_organization_id,auth.uid()) then
    raise exception 'Only the President may grant inventory permissions' using errcode='42501';
  end if;
  if p_inventory_category is null or p_inventory_category not in ('archery_equipment','workshop_equipment','targets_supports')
    or p_permission_level is null or p_permission_level not in ('read','edit','read_edit') then
    raise exception 'Invalid inventory permission' using errcode='22023';
  end if;
  if not exists(select 1 from public.organization_functional_responsibilities r
    where r.id=p_responsibility_id and r.organization_id=p_organization_id and r.status='active') then
    raise exception 'Active functional responsibility not found' using errcode='22023';
  end if;
  insert into public.organization_inventory_responsibility_permissions
    (organization_id,responsibility_id,inventory_category,permission_level,granted_by_account_id)
  values(p_organization_id,p_responsibility_id,p_inventory_category,p_permission_level,auth.uid())
  on conflict(responsibility_id,inventory_category) do update
    set permission_level=excluded.permission_level,granted_by_account_id=excluded.granted_by_account_id;
  perform app_private.write_audit_event(auth.uid(),'organization.inventory_permission_granted','organization',
    p_organization_id,'success',pg_catalog.jsonb_build_object(
      'responsibility_id',p_responsibility_id,'inventory_category',p_inventory_category,'permission_level',p_permission_level
    ),null);
  return true;
end;
$$;

create function public.revoke_organization_inventory_responsibility_permission(
  p_organization_id uuid,p_responsibility_id uuid,p_inventory_category text
) returns boolean language plpgsql security definer set search_path=''
as $$
begin
  if auth.uid() is null or not app_private.is_active_organization_president(p_organization_id,auth.uid()) then
    raise exception 'Only the President may revoke inventory permissions' using errcode='42501';
  end if;
  if p_inventory_category is null or p_inventory_category not in ('archery_equipment','workshop_equipment','targets_supports') then
    raise exception 'Invalid inventory category' using errcode='22023';
  end if;
  delete from public.organization_inventory_responsibility_permissions
  where organization_id=p_organization_id and responsibility_id=p_responsibility_id
    and inventory_category=p_inventory_category;
  if not found then return false; end if;
  perform app_private.write_audit_event(auth.uid(),'organization.inventory_permission_revoked','organization',
    p_organization_id,'success',pg_catalog.jsonb_build_object(
      'responsibility_id',p_responsibility_id,'inventory_category',p_inventory_category
    ),null);
  return true;
end;
$$;

revoke all on function public.get_organization_inventory_permission_settings(uuid) from public,anon,authenticated,service_role;
revoke all on function public.set_organization_inventory_responsibility_permission(uuid,uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function public.revoke_organization_inventory_responsibility_permission(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_inventory_permission_settings(uuid) to authenticated;
grant execute on function public.set_organization_inventory_responsibility_permission(uuid,uuid,text,text) to authenticated;
grant execute on function public.revoke_organization_inventory_responsibility_permission(uuid,uuid,text) to authenticated;

commit;
