-- Archery Manager V2
-- Organization document RPCs and orphan-safe private Storage cleanup.
begin;

create or replace function public.can_delete_organization_document_storage(
  p_organization_id uuid,
  p_document_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.has_organization_document_permission(p_organization_id, 'manage')
    and (
      not exists (
        select 1 from public.organization_documents d
        where d.id = p_document_id and d.organization_id = p_organization_id
      )
      or exists (
        select 1 from public.organization_documents d
        where d.id = p_document_id
          and d.organization_id = p_organization_id
          and d.scope = 'internal'
      )
    );
$$;

create or replace function public.list_organization_documents(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null
    or not app_private.has_organization_document_permission(p_organization_id, 'view')
  then
    raise exception 'Organization document access denied' using errcode = '42501';
  end if;

  return coalesce((
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'document_id', d.id,
        'scope', d.scope,
        'title', d.title,
        'description', d.description,
        'original_filename', d.original_filename,
        'content_type', d.content_type,
        'byte_size', d.byte_size,
        'recipient_account_id', d.recipient_account_id,
        'issued_at', d.issued_at,
        'created_at', d.created_at,
        'storage_path', d.storage_path
      ) order by d.created_at desc, d.id
    )
    from public.organization_documents d
    where d.organization_id = p_organization_id
  ), '[]'::jsonb);
end;
$$;

create function public.create_organization_document_metadata(
  p_organization_id uuid,
  p_document_id uuid,
  p_scope text,
  p_title text,
  p_description text,
  p_original_filename text,
  p_content_type text,
  p_byte_size bigint,
  p_recipient_account_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null
    or not app_private.has_organization_document_permission(p_organization_id, 'manage')
  then
    raise exception 'Organization document management denied' using errcode = '42501';
  end if;

  if p_document_id is null
    or p_scope not in ('internal', 'issued_to_archer')
    or p_title is null or pg_catalog.char_length(pg_catalog.btrim(p_title)) not between 1 and 180
    or (p_description is not null and pg_catalog.char_length(p_description) > 2000)
    or p_original_filename is null or pg_catalog.char_length(pg_catalog.btrim(p_original_filename)) not between 1 and 255
    or p_content_type is null or pg_catalog.char_length(p_content_type) not between 3 and 160
    or p_byte_size is null or p_byte_size not between 1 and 20971520
  then
    raise exception 'Invalid Organization document metadata' using errcode = '22023';
  end if;

  if p_scope = 'internal' and p_recipient_account_id is not null then
    raise exception 'Internal documents cannot have a personal recipient' using errcode = '22023';
  end if;

  if p_scope = 'issued_to_archer' and (
    p_recipient_account_id is null
    or not exists (
      select 1 from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      where m.organization_id = p_organization_id
        and m.account_id = p_recipient_account_id
        and m.status = 'active'
        and m.joined_on <= current_date
    )
  ) then
    raise exception 'The recipient must be an active Archer member of this Organization' using errcode = '22023';
  end if;

  insert into public.organization_documents (
    id, organization_id, storage_path, scope, title, description,
    original_filename, content_type, byte_size, recipient_account_id,
    issued_at, created_by_account_id
  ) values (
    p_document_id, p_organization_id,
    p_organization_id::text || '/' || p_document_id::text,
    p_scope, pg_catalog.btrim(p_title), nullif(pg_catalog.btrim(coalesce(p_description, '')), ''),
    pg_catalog.btrim(p_original_filename), pg_catalog.btrim(p_content_type), p_byte_size,
    p_recipient_account_id,
    case when p_scope = 'issued_to_archer' then pg_catalog.clock_timestamp() else null end,
    v_actor
  );

  perform app_private.write_audit_event(
    v_actor,
    case when p_scope = 'issued_to_archer' then 'organization.document_issued' else 'organization.document_uploaded' end,
    'organization', p_organization_id, 'success',
    pg_catalog.jsonb_build_object(
      'document_id', p_document_id,
      'scope', p_scope,
      'recipient_account_id', p_recipient_account_id
    ), null
  );

  return p_document_id;
end;
$$;

create function public.delete_organization_internal_document(
  p_organization_id uuid,
  p_document_id uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null
    or not app_private.has_organization_document_permission(p_organization_id, 'manage')
  then
    raise exception 'Organization document management denied' using errcode = '42501';
  end if;

  delete from public.organization_documents
  where id = p_document_id
    and organization_id = p_organization_id
    and scope = 'internal';

  if not found then
    raise exception 'Only an internal Organization document can be deleted' using errcode = '42501';
  end if;

  perform app_private.write_audit_event(
    v_actor, 'organization.document_deleted', 'organization',
    p_organization_id, 'success',
    pg_catalog.jsonb_build_object('document_id', p_document_id), null
  );
  return true;
end;
$$;

create function public.list_my_issued_organization_documents()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;

  return coalesce((
    select pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'document_id', d.id,
        'organization_id', d.organization_id,
        'organization_name', o.display_name,
        'title', d.title,
        'description', d.description,
        'original_filename', d.original_filename,
        'content_type', d.content_type,
        'byte_size', d.byte_size,
        'issued_at', d.issued_at,
        'storage_path', d.storage_path
      ) order by d.issued_at desc, d.id
    )
    from public.organization_documents d
    join public.organizations o on o.id = d.organization_id
    where d.scope = 'issued_to_archer'
      and d.recipient_account_id = v_actor
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.list_organization_documents(uuid) from public, anon, authenticated, service_role;
revoke all on function public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid) from public, anon, authenticated, service_role;
revoke all on function public.delete_organization_internal_document(uuid,uuid) from public, anon, authenticated, service_role;
revoke all on function public.list_my_issued_organization_documents() from public, anon, authenticated, service_role;
grant execute on function public.list_organization_documents(uuid) to authenticated;
grant execute on function public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid) to authenticated;
grant execute on function public.delete_organization_internal_document(uuid,uuid) to authenticated;
grant execute on function public.list_my_issued_organization_documents() to authenticated;

comment on function public.list_organization_documents(uuid) is
  'Lists private documents for an Organization only to its authorized document managers.';
comment on function public.create_organization_document_metadata(uuid,uuid,text,text,text,text,text,bigint,uuid) is
  'Registers a private Organization document. Issued documents require a current active Archer membership and become immutable/permanent.';
comment on function public.delete_organization_internal_document(uuid,uuid) is
  'Deletes metadata for internal Organization documents only. Issued Archer documents cannot be removed.';
comment on function public.list_my_issued_organization_documents() is
  'Lists documents issued to the authenticated Archer independently of continued Organization membership.';

commit;
