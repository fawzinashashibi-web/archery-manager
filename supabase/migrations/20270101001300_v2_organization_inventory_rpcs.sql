-- Archery Manager V2
-- Authorized inventory read/write RPCs. Tables remain inaccessible directly.
begin;

create function public.list_organization_inventory(
  p_organization_id uuid,
  p_inventory_category text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_is_member boolean := false;
begin
  if p_organization_id is null
    or p_inventory_category not in ('archery_equipment', 'workshop_equipment', 'targets_supports')
  then
    raise exception 'Invalid Organization inventory query' using errcode = '22023';
  end if;

  if v_actor is not null then
    select exists (
      select 1
      from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      where m.organization_id = p_organization_id
        and m.account_id = v_actor
        and m.status = 'active'
        and m.joined_on <= current_date
    ) into v_is_member;
  end if;

  return coalesce((
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'item_id', i.id,
        'inventory_category', i.inventory_category,
        'name', i.name,
        'description', i.description,
        'visibility', i.visibility,
        'details', i.details,
        'created_at', i.created_at,
        'updated_at', i.updated_at
      ) order by pg_catalog.lower(i.name), i.id
    )
    from public.organization_inventory_items i
    where i.organization_id = p_organization_id
      and i.inventory_category = p_inventory_category
      and (
        i.visibility = 'public'
        or (i.visibility = 'protected' and v_is_member)
        or (i.visibility = 'private' and v_actor is not null
          and app_private.has_organization_inventory_permission(
            p_organization_id, p_inventory_category, 'read'
          ))
      )
  ), '[]'::jsonb);
end;
$$;

create function public.create_organization_inventory_item(
  p_organization_id uuid,
  p_inventory_category text,
  p_name text,
  p_description text,
  p_visibility text default 'protected',
  p_details jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_id uuid := pg_catalog.gen_random_uuid();
begin
  if v_actor is null or not app_private.has_organization_inventory_permission(
    p_organization_id, p_inventory_category, 'edit'
  ) then
    raise exception 'Organization inventory edit denied' using errcode = '42501';
  end if;
  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 1 and 180
    or p_description is null or pg_catalog.char_length(pg_catalog.btrim(p_description)) not between 1 and 4000
    or p_visibility not in ('private', 'protected', 'public')
    or p_details is null or pg_catalog.jsonb_typeof(p_details) <> 'object'
  then
    raise exception 'Invalid Organization inventory item' using errcode = '22023';
  end if;

  insert into public.organization_inventory_items(
    id, organization_id, inventory_category, name, description,
    visibility, details, created_by_account_id, updated_by_account_id
  ) values (
    v_id, p_organization_id, p_inventory_category, pg_catalog.btrim(p_name),
    pg_catalog.btrim(p_description), p_visibility, p_details, v_actor, v_actor
  );

  perform app_private.write_audit_event(
    v_actor, 'organization.inventory_item_created', 'organization',
    p_organization_id, 'success',
    pg_catalog.jsonb_build_object('item_id', v_id, 'category', p_inventory_category), null
  );
  return v_id;
end;
$$;

create function public.update_organization_inventory_item(
  p_organization_id uuid,
  p_item_id uuid,
  p_name text,
  p_description text,
  p_visibility text,
  p_details jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_category text;
begin
  select inventory_category into v_category
  from public.organization_inventory_items
  where id = p_item_id and organization_id = p_organization_id;

  if v_actor is null or v_category is null
    or not app_private.has_organization_inventory_permission(p_organization_id, v_category, 'edit')
  then
    raise exception 'Organization inventory edit denied' using errcode = '42501';
  end if;
  if p_name is null or pg_catalog.char_length(pg_catalog.btrim(p_name)) not between 1 and 180
    or p_description is null or pg_catalog.char_length(pg_catalog.btrim(p_description)) not between 1 and 4000
    or p_visibility not in ('private', 'protected', 'public')
    or p_details is null or pg_catalog.jsonb_typeof(p_details) <> 'object'
  then
    raise exception 'Invalid Organization inventory item' using errcode = '22023';
  end if;

  update public.organization_inventory_items
  set name = pg_catalog.btrim(p_name),
      description = pg_catalog.btrim(p_description),
      visibility = p_visibility,
      details = p_details,
      updated_by_account_id = v_actor
  where id = p_item_id and organization_id = p_organization_id;

  perform app_private.write_audit_event(
    v_actor, 'organization.inventory_item_updated', 'organization',
    p_organization_id, 'success',
    pg_catalog.jsonb_build_object('item_id', p_item_id, 'category', v_category), null
  );
  return true;
end;
$$;

create function public.delete_organization_inventory_item(
  p_organization_id uuid,
  p_item_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_category text;
begin
  select inventory_category into v_category
  from public.organization_inventory_items
  where id = p_item_id and organization_id = p_organization_id;

  if v_actor is null or v_category is null
    or not app_private.has_organization_inventory_permission(p_organization_id, v_category, 'edit')
  then
    raise exception 'Organization inventory edit denied' using errcode = '42501';
  end if;

  delete from public.organization_inventory_items
  where id = p_item_id and organization_id = p_organization_id;

  perform app_private.write_audit_event(
    v_actor, 'organization.inventory_item_deleted', 'organization',
    p_organization_id, 'success',
    pg_catalog.jsonb_build_object('item_id', p_item_id, 'category', v_category), null
  );
  return true;
end;
$$;

revoke all on function public.list_organization_inventory(uuid,text) from public, anon, authenticated, service_role;
revoke all on function public.create_organization_inventory_item(uuid,text,text,text,text,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.update_organization_inventory_item(uuid,uuid,text,text,text,jsonb) from public, anon, authenticated, service_role;
revoke all on function public.delete_organization_inventory_item(uuid,uuid) from public, anon, authenticated, service_role;
grant execute on function public.list_organization_inventory(uuid,text) to anon, authenticated;
grant execute on function public.create_organization_inventory_item(uuid,text,text,text,text,jsonb) to authenticated;
grant execute on function public.update_organization_inventory_item(uuid,uuid,text,text,text,jsonb) to authenticated;
grant execute on function public.delete_organization_inventory_item(uuid,uuid) to authenticated;

comment on function public.list_organization_inventory(uuid,text) is
  'Lists public items to everyone, protected items to active members and private items to authorized inventory readers.';
comment on function public.create_organization_inventory_item(uuid,text,text,text,text,jsonb) is
  'Creates an inventory item only for an account with edit permission for the selected category.';
comment on function public.update_organization_inventory_item(uuid,uuid,text,text,text,jsonb) is
  'Updates an inventory item only for an account with edit permission for its category.';
comment on function public.delete_organization_inventory_item(uuid,uuid) is
  'Deletes an inventory item only for an account with edit permission for its category.';

commit;
