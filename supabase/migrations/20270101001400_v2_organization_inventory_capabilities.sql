begin;
create function public.can_edit_organization_inventory(p_organization_id uuid,p_inventory_category text)
returns boolean language sql stable security definer set search_path=''
as $$ select auth.uid() is not null and app_private.has_organization_inventory_permission(p_organization_id,p_inventory_category,'edit'); $$;
revoke all on function public.can_edit_organization_inventory(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.can_edit_organization_inventory(uuid,text) to authenticated;
comment on function public.can_edit_organization_inventory(uuid,text) is 'Returns whether the current account may edit the selected Organization inventory category.';
commit;
