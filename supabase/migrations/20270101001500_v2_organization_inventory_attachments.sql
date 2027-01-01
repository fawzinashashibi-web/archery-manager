-- Optional photos and technical documents attached to Organization inventory items.
begin;
create unique index organization_inventory_items_id_org_unique on public.organization_inventory_items(id,organization_id);

create table public.organization_inventory_attachments (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null,
  inventory_item_id uuid not null references public.organization_inventory_items(id) on delete cascade,
  storage_path text not null unique,
  title text not null,
  original_filename text not null,
  content_type text not null,
  byte_size bigint not null,
  created_by_account_id uuid references public.user_accounts(id) on delete set null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_inventory_attachments_item_org_fk
    foreign key (inventory_item_id, organization_id)
    references public.organization_inventory_items(id, organization_id) on delete cascade,
  constraint organization_inventory_attachments_path_check
    check (storage_path = organization_id::text || '/' || inventory_item_id::text || '/' || id::text),
  constraint organization_inventory_attachments_title_check
    check (title = pg_catalog.btrim(title) and pg_catalog.char_length(title) between 1 and 180),
  constraint organization_inventory_attachments_filename_check
    check (original_filename = pg_catalog.btrim(original_filename) and pg_catalog.char_length(original_filename) between 1 and 255),
  constraint organization_inventory_attachments_type_check
    check (content_type in ('application/pdf','image/jpeg','image/png','image/webp','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet')),
  constraint organization_inventory_attachments_size_check check (byte_size between 1 and 20971520)
);
create unique index organization_inventory_attachments_id_org_unique on public.organization_inventory_attachments(id,organization_id);
create index organization_inventory_attachments_item_created_idx on public.organization_inventory_attachments(inventory_item_id,created_at desc);
alter table public.organization_inventory_attachments enable row level security;
alter table public.organization_inventory_attachments force row level security;
revoke all on table public.organization_inventory_attachments from public,anon,authenticated,service_role;
grant select,insert,delete on table public.organization_inventory_attachments to service_role;

create function public.list_organization_inventory_attachments(p_organization_id uuid,p_item_id uuid)
returns jsonb language sql stable security definer set search_path=''
as $$
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
   'attachment_id',a.id,'title',a.title,'original_filename',a.original_filename,
   'content_type',a.content_type,'byte_size',a.byte_size,'storage_path',a.storage_path,
   'created_at',a.created_at
 ) order by a.created_at desc),'[]'::jsonb)
 from public.organization_inventory_attachments a
 join public.organization_inventory_items i on i.id=a.inventory_item_id and i.organization_id=a.organization_id
 where a.organization_id=p_organization_id and a.inventory_item_id=p_item_id
 and (
   i.visibility='public'
   or (i.visibility='protected' and exists(
     select 1 from public.organization_memberships m join public.user_accounts u on u.id=m.account_id and u.status='active'
     where m.organization_id=i.organization_id and m.account_id=auth.uid() and m.status='active' and m.joined_on<=current_date
   ))
   or (i.visibility='private' and app_private.has_organization_inventory_permission(i.organization_id,i.inventory_category,'read'))
 );
$$;

create function public.create_organization_inventory_attachment(
 p_organization_id uuid,p_item_id uuid,p_attachment_id uuid,p_title text,p_original_filename text,
 p_content_type text,p_byte_size bigint
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_category text; v_path text;
begin
 select inventory_category into v_category from public.organization_inventory_items
 where id=p_item_id and organization_id=p_organization_id;
 if auth.uid() is null or v_category is null or not app_private.has_organization_inventory_permission(p_organization_id,v_category,'edit') then
   raise exception 'Inventory attachment upload denied' using errcode='42501';
 end if;
 if p_attachment_id is null or p_title is null or pg_catalog.char_length(pg_catalog.btrim(p_title)) not between 1 and 180
 or p_original_filename is null or pg_catalog.char_length(pg_catalog.btrim(p_original_filename)) not between 1 and 255
 or p_content_type not in ('application/pdf','image/jpeg','image/png','image/webp','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet')
 or p_byte_size not between 1 and 20971520 then
   raise exception 'Invalid inventory attachment metadata' using errcode='22023';
 end if;
 v_path:=p_organization_id::text||'/'||p_item_id::text||'/'||p_attachment_id::text;
 insert into public.organization_inventory_attachments(id,organization_id,inventory_item_id,storage_path,title,original_filename,content_type,byte_size,created_by_account_id)
 values(p_attachment_id,p_organization_id,p_item_id,v_path,pg_catalog.btrim(p_title),pg_catalog.btrim(p_original_filename),p_content_type,p_byte_size,auth.uid());
 perform app_private.write_audit_event(auth.uid(),'organization.inventory_attachment_created','organization',p_organization_id,'success',
   pg_catalog.jsonb_build_object('item_id',p_item_id,'attachment_id',p_attachment_id),null);
 return p_attachment_id;
end;
$$;

create function public.delete_organization_inventory_attachment(p_organization_id uuid,p_attachment_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare v_item uuid; v_category text;
begin
 select a.inventory_item_id,i.inventory_category into v_item,v_category
 from public.organization_inventory_attachments a
 join public.organization_inventory_items i on i.id=a.inventory_item_id and i.organization_id=a.organization_id
 where a.id=p_attachment_id and a.organization_id=p_organization_id;
 if auth.uid() is null or v_item is null or not app_private.has_organization_inventory_permission(p_organization_id,v_category,'edit') then
   raise exception 'Inventory attachment deletion denied' using errcode='42501';
 end if;
 delete from public.organization_inventory_attachments where id=p_attachment_id and organization_id=p_organization_id;
 perform app_private.write_audit_event(auth.uid(),'organization.inventory_attachment_deleted','organization',p_organization_id,'success',
   pg_catalog.jsonb_build_object('item_id',v_item,'attachment_id',p_attachment_id),null);
 return true;
end;
$$;

create function public.can_access_organization_inventory_attachment_storage(p_organization_id uuid,p_item_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.organization_inventory_items i
 where i.organization_id=p_organization_id and i.id=p_item_id and (
   i.visibility='public'
   or (i.visibility='protected' and exists(select 1 from public.organization_memberships m join public.user_accounts u on u.id=m.account_id and u.status='active'
     where m.organization_id=i.organization_id and m.account_id=auth.uid() and m.status='active' and m.joined_on<=current_date))
   or (i.visibility='private' and app_private.has_organization_inventory_permission(i.organization_id,i.inventory_category,'read'))
 ));
$$;
create function public.can_manage_organization_inventory_attachment_storage(p_organization_id uuid,p_item_id uuid)
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.organization_inventory_items i where i.organization_id=p_organization_id and i.id=p_item_id
 and app_private.has_organization_inventory_permission(i.organization_id,i.inventory_category,'edit')); $$;

revoke all on function public.list_organization_inventory_attachments(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.create_organization_inventory_attachment(uuid,uuid,uuid,text,text,text,bigint) from public,anon,authenticated,service_role;
revoke all on function public.delete_organization_inventory_attachment(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.can_access_organization_inventory_attachment_storage(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.can_manage_organization_inventory_attachment_storage(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.list_organization_inventory_attachments(uuid,uuid) to anon,authenticated;
grant execute on function public.create_organization_inventory_attachment(uuid,uuid,uuid,text,text,text,bigint) to authenticated;
grant execute on function public.delete_organization_inventory_attachment(uuid,uuid) to authenticated;
grant execute on function public.can_access_organization_inventory_attachment_storage(uuid,uuid) to anon,authenticated;
grant execute on function public.can_manage_organization_inventory_attachment_storage(uuid,uuid) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('organization-inventory-files','organization-inventory-files',false,20971520,
 array['application/pdf','image/jpeg','image/png','image/webp','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.oasis.opendocument.text','application/vnd.oasis.opendocument.spreadsheet'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;

create policy "Visible inventory attachments can be read"
on storage.objects for select to anon,authenticated
using(bucket_id='organization-inventory-files'
 and public.can_access_organization_inventory_attachment_storage(
   nullif((storage.foldername(name))[1],'')::uuid,
   nullif((storage.foldername(name))[2],'')::uuid
 ));
create policy "Inventory editors can upload attachments"
on storage.objects for insert to authenticated
with check(bucket_id='organization-inventory-files'
 and public.can_manage_organization_inventory_attachment_storage(
   nullif((storage.foldername(name))[1],'')::uuid,
   nullif((storage.foldername(name))[2],'')::uuid
 )
 and pg_catalog.array_length(storage.foldername(name),1)=2
 and storage.filename(name) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
);
create policy "Inventory editors can delete attachments"
on storage.objects for delete to authenticated
using(bucket_id='organization-inventory-files'
 and public.can_manage_organization_inventory_attachment_storage(
   nullif((storage.foldername(name))[1],'')::uuid,
   nullif((storage.foldername(name))[2],'')::uuid
 ));
commit;
