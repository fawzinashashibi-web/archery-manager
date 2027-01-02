begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(13);

select extensions.ok(
  pg_catalog.to_regprocedure('public.list_organization_documents(uuid)') is not null,
  'the Organization document list RPC exists'
);
select extensions.ok(
  pg_catalog.to_regprocedure('public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid)') is not null,
  'the guarded document metadata creation RPC exists'
);
select extensions.ok(
  pg_catalog.to_regprocedure('public.delete_organization_internal_document(uuid,uuid)') is not null,
  'the internal-only document deletion RPC exists'
);
select extensions.ok(
  pg_catalog.to_regprocedure('public.list_my_issued_organization_documents()') is not null,
  'the Archer personal document list RPC exists'
);
select extensions.ok(
  pg_catalog.has_function_privilege('authenticated','public.list_organization_documents(uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.delete_organization_internal_document(uuid,uuid)','EXECUTE')
  and pg_catalog.has_function_privilege('authenticated','public.list_my_issued_organization_documents()','EXECUTE'),
  'authenticated clients can invoke the guarded document RPCs'
);
select extensions.ok(
  not pg_catalog.has_function_privilege('anon','public.list_organization_documents(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.delete_organization_internal_document(uuid,uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.list_my_issued_organization_documents()','EXECUTE'),
  'anonymous visitors cannot invoke private document RPCs'
);
select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p
   where p.oid='public.list_organization_documents(uuid)'::regprocedure),
  'Organization document listing is SECURITY DEFINER with an empty search_path'
);
select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p
   where p.oid='public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid)'::regprocedure),
  'document creation is SECURITY DEFINER with an empty search_path'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef('public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid)'::regprocedure)
    like '%The recipient must be an active Archer member%'
    and pg_catalog.pg_get_functiondef('public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid)'::regprocedure)
    like '%organization.document_issued%'),
  'issued documents are limited to active members and audited'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef('public.delete_organization_internal_document(uuid,uuid)'::regprocedure)
    like '%scope = ''internal''%'
    and pg_catalog.pg_get_functiondef('public.delete_organization_internal_document(uuid,uuid)'::regprocedure)
    like '%Only an internal Organization document can be deleted%'),
  'the deletion RPC refuses issued Archer documents'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef('public.list_my_issued_organization_documents()'::regprocedure)
    like '%d.recipient_account_id = v_actor%'
    and pg_catalog.pg_get_functiondef('public.list_my_issued_organization_documents()'::regprocedure)
    like '%d.scope = ''issued_to_archer''%'),
  'the personal document list is strictly scoped to its recipient'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef('public.can_delete_organization_document_storage(uuid,uuid)'::regprocedure)
    like '%not exists%'
    and pg_catalog.pg_get_functiondef('public.can_delete_organization_document_storage(uuid,uuid)'::regprocedure)
    like '%scope = ''internal''%'),
  'Storage cleanup is restricted to managers and internal or unregistered objects'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid)
   from pg_catalog.pg_constraint
   where conrelid = 'public.organization_documents'::regclass
     and conname = 'organization_documents_content_type_check')
   like '%application/pdf%'
   and (select pg_catalog.pg_get_constraintdef(oid)
        from pg_catalog.pg_constraint
        where conrelid = 'public.organization_documents'::regclass
          and conname = 'organization_documents_content_type_check')
   like '%application/vnd.oasis.opendocument.spreadsheet%',
  'document metadata accepts only the supported file MIME types'
);
select * from extensions.finish();
rollback;
