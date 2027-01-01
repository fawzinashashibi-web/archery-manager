-- Organization document privacy and permanent Archer-issued records.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(12);

select extensions.ok(
  pg_catalog.to_regclass('public.organization_documents') is not null,
  'the Organization document metadata table exists'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class
   where oid = 'public.organization_documents'::regclass),
  'document metadata enforces row-level security'
);
select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated','public.organization_documents','SELECT')
  and not pg_catalog.has_table_privilege('anon','public.organization_documents','SELECT'),
  'browser roles cannot read document metadata directly'
);
select extensions.ok(
  (select not public
   from storage.buckets where id = 'organization-documents'),
  'Organization documents are stored in a private bucket'
);
select extensions.ok(
  pg_catalog.to_regprocedure('app_private.has_organization_document_permission(uuid,text)') is not null,
  'document permissions have a dedicated Organization-scoped predicate'
);
select extensions.ok(
  pg_catalog.to_regprocedure('public.can_access_organization_document_storage(uuid,uuid)') is not null
  and pg_catalog.to_regprocedure('public.can_upload_organization_document_storage(uuid)') is not null
  and pg_catalog.to_regprocedure('public.can_delete_organization_document_storage(uuid,uuid)') is not null,
  'Storage access, upload and deletion use dedicated authorization helpers'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.can_access_organization_document_storage(uuid,uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.can_access_organization_document_storage(uuid,uuid)','EXECUTE'),
  'only authenticated users can evaluate private document access'
);
select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p
   where p.oid = 'public.can_access_organization_document_storage(uuid,uuid)'::regprocedure),
  'the Storage access helper is SECURITY DEFINER with an empty search_path'
);
select extensions.ok(
  exists (select 1 from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='Organization document owners and recipients can read files')
  and exists (select 1 from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname='Authorized Organization managers delete internal documents only'),
  'Storage policies separate private reads from internal-only deletion'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef('app_private.guard_issued_organization_document()'::regprocedure)
    like '%An issued Archer document is permanent%'
    and pg_catalog.pg_get_functiondef('app_private.guard_issued_organization_document()'::regprocedure)
    like '%An issued Archer document is immutable%'),
  'issued document records cannot be changed or deleted'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid) like '%issued_to_archer%'
   from pg_catalog.pg_constraint
   where conrelid='public.organization_documents'::regclass
     and conname='organization_documents_issuance_check'),
  'issued documents require both a recipient account and issuance timestamp'
);
select extensions.ok(
  not exists (
    select 1 from pg_catalog.pg_policies
    where schemaname='storage' and tablename='objects'
      and policyname ilike '%update%organization%document%'
  ),
  'there is no direct Storage replacement policy for documents'
);

select * from extensions.finish();
rollback;
