begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(16);
select extensions.ok(pg_catalog.to_regclass('public.organization_inventory_attachments') is not null,'inventory attachments have a metadata table');
select extensions.ok((select relrowsecurity and relforcerowsecurity from pg_catalog.pg_class where oid='public.organization_inventory_attachments'::regclass),'attachment metadata enforces RLS');
select extensions.ok(not pg_catalog.has_table_privilege('authenticated','public.organization_inventory_attachments','SELECT'),'browser roles cannot directly read attachment metadata');
select extensions.ok((select not public from storage.buckets where id='organization-inventory-files'),'inventory attachments use private storage');
select extensions.ok(pg_catalog.to_regprocedure('public.list_organization_inventory_attachments(uuid,uuid)') is not null,'attachment listing RPC exists');
select extensions.ok(pg_catalog.to_regprocedure('public.create_organization_inventory_attachment(uuid,uuid,uuid,text,text,text,bigint)') is not null,'attachment creation RPC exists');
select extensions.ok(pg_catalog.to_regprocedure('public.delete_organization_inventory_attachment(uuid,uuid)') is not null,'attachment deletion RPC exists');
select extensions.ok(pg_catalog.has_function_privilege('authenticated','public.create_organization_inventory_attachment(uuid,uuid,uuid,text,text,text,bigint)','EXECUTE') and not pg_catalog.has_function_privilege('anon','public.create_organization_inventory_attachment(uuid,uuid,uuid,text,text,text,bigint)','EXECUTE'),'only authenticated accounts can add attachments');
select extensions.ok(pg_catalog.has_function_privilege('anon','public.list_organization_inventory_attachments(uuid,uuid)','EXECUTE'),'public visitors can list attachments for public inventory items');
select extensions.ok(pg_catalog.to_regprocedure('public.can_access_organization_inventory_attachment_storage(uuid,uuid,uuid)') is not null and pg_catalog.to_regprocedure('public.can_access_organization_inventory_attachment_storage(uuid,uuid)') is null,'storage reads are authorized against the exact attachment metadata record');
select extensions.ok(pg_catalog.has_function_privilege('authenticated','public.can_manage_organization_inventory_attachment_storage(uuid,uuid)','EXECUTE') and not pg_catalog.has_function_privilege('anon','public.can_manage_organization_inventory_attachment_storage(uuid,uuid)','EXECUTE'),'storage management helper is restricted to authenticated accounts');
select extensions.ok((select count(*)=3 from pg_catalog.pg_policies where schemaname='storage' and tablename='objects' and policyname in ('Visible inventory attachments can be read','Inventory editors can upload attachments','Inventory editors can delete attachments')),'storage has separate read, upload and delete policies');
select extensions.ok(exists(select 1 from pg_catalog.pg_constraint where conrelid='public.organization_inventory_attachments'::regclass and conname='organization_inventory_attachments_path_check'),'attachment storage paths are constrained to their organization, item and attachment identifiers');
select extensions.ok(exists(select 1 from pg_catalog.pg_constraint where conrelid='public.organization_inventory_attachments'::regclass and conname='organization_inventory_attachments_item_org_fk' and confdeltype='c'),'deleting an inventory item cascades its attachment metadata');
select extensions.ok(not pg_catalog.has_table_privilege('authenticated','public.organization_inventory_attachments','UPDATE') and not pg_catalog.has_table_privilege('anon','public.organization_inventory_attachments','DELETE'),'browser roles cannot mutate attachment metadata directly');
select extensions.ok(
  (select pg_catalog.pg_get_functiondef('public.can_access_organization_inventory_attachment_storage(uuid,uuid,uuid)'::regprocedure)
   like '%organization_inventory_attachments%'
   and pg_catalog.pg_get_functiondef('public.can_access_organization_inventory_attachment_storage(uuid,uuid,uuid)'::regprocedure)
   like '%p_attachment_id%')
  and exists(select 1 from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='Visible inventory attachments can be read'
      and qual like '%storage.filename(name)%'),
  'Storage reads require a matching attachment row, so orphaned files are not accessible'
);
select * from extensions.finish();
rollback;
