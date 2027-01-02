-- Bind private Storage reads to a live attachment metadata record.
-- This lets metadata be removed before file cleanup without leaving an orphan readable.
begin;

drop policy if exists "Visible inventory attachments can be read" on storage.objects;
drop function if exists public.can_access_organization_inventory_attachment_storage(uuid,uuid);

create function public.can_access_organization_inventory_attachment_storage(
  p_organization_id uuid,
  p_item_id uuid,
  p_attachment_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_inventory_attachments a
    join public.organization_inventory_items i
      on i.id = a.inventory_item_id
     and i.organization_id = a.organization_id
    where a.id = p_attachment_id
      and a.organization_id = p_organization_id
      and a.inventory_item_id = p_item_id
      and (
        i.visibility = 'public'
        or (
          i.visibility = 'protected'
          and exists (
            select 1
            from public.organization_memberships m
            join public.user_accounts u
              on u.id = m.account_id
             and u.status = 'active'
            where m.organization_id = i.organization_id
              and m.account_id = auth.uid()
              and m.status = 'active'
              and m.joined_on <= current_date
          )
        )
        or (
          i.visibility = 'private'
          and app_private.has_organization_inventory_permission(
            i.organization_id,
            i.inventory_category,
            'read'
          )
        )
      )
  );
$$;

revoke all on function public.can_access_organization_inventory_attachment_storage(uuid,uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.can_access_organization_inventory_attachment_storage(uuid,uuid,uuid)
  to anon, authenticated;

create policy "Visible inventory attachments can be read"
on storage.objects for select
to anon, authenticated
using (
  bucket_id = 'organization-inventory-files'
  and public.can_access_organization_inventory_attachment_storage(
    nullif((storage.foldername(name))[1], '')::uuid,
    nullif((storage.foldername(name))[2], '')::uuid,
    nullif(storage.filename(name), '')::uuid
  )
);

comment on function public.can_access_organization_inventory_attachment_storage(uuid,uuid,uuid) is
  'Private Storage read access requires a live attachment metadata row matching the organization, item and attachment IDs, plus the item visibility policy.';

commit;
