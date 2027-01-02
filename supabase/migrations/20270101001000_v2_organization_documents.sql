-- Archery Manager V2
-- Private Organization documents, with permanent records for documents issued to Archers.
begin;

create table public.organization_documents (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations(id) on delete restrict,
  storage_path text not null unique,
  scope text not null default 'internal',
  title text not null,
  description text,
  original_filename text not null,
  content_type text not null,
  byte_size bigint not null,
  recipient_account_id uuid
    references public.user_accounts(id) on delete restrict,
  issued_at timestamptz,
  created_by_account_id uuid
    references public.user_accounts(id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint organization_documents_scope_check
    check (scope in ('internal', 'issued_to_archer')),
  constraint organization_documents_path_check
    check (storage_path = organization_id::text || '/' || id::text),
  constraint organization_documents_title_check
    check (title = pg_catalog.btrim(title)
      and pg_catalog.char_length(title) between 1 and 180),
  constraint organization_documents_description_check
    check (description is null or pg_catalog.char_length(description) <= 2000),
  constraint organization_documents_filename_check
    check (original_filename = pg_catalog.btrim(original_filename)
      and pg_catalog.char_length(original_filename) between 1 and 255),
  constraint organization_documents_content_type_check
    check (content_type = pg_catalog.btrim(content_type)
      and pg_catalog.char_length(content_type) between 3 and 160),
  constraint organization_documents_size_check
    check (byte_size between 1 and 20971520),
  constraint organization_documents_issuance_check
    check (
      (scope = 'internal' and recipient_account_id is null and issued_at is null)
      or (scope = 'issued_to_archer' and recipient_account_id is not null and issued_at is not null)
    )
);

comment on table public.organization_documents is
  'Private Organization documents. Internal records are Organization-managed; issued_to_archer records are permanently retained in the named Archer account and cannot be changed or deleted by the Organization.';
comment on column public.organization_documents.storage_path is
  'Private Storage object path: {organization_id}/{document_id}. Never expose a public object URL.';
comment on column public.organization_documents.recipient_account_id is
  'Personal account receiving an issued document. Access remains account-scoped and does not depend on continued Organization membership.';

create index organization_documents_org_created_idx
  on public.organization_documents(organization_id, created_at desc);
create index organization_documents_recipient_created_idx
  on public.organization_documents(recipient_account_id, issued_at desc)
  where scope = 'issued_to_archer';

create trigger organization_documents_set_updated_at
before update on public.organization_documents
for each row execute function app_private.set_updated_at();

create function app_private.guard_issued_organization_document()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.scope = 'issued_to_archer' then
      raise exception 'An issued Archer document is permanent'
        using errcode = '55000';
    end if;
    return old;
  end if;

  if old.scope = 'issued_to_archer' then
    raise exception 'An issued Archer document is immutable'
      using errcode = '55000';
  end if;

  if new.scope = 'issued_to_archer' then
    if new.recipient_account_id is null then
      raise exception 'An issued document requires an Archer account'
        using errcode = '23514';
    end if;
    new.issued_at := coalesce(new.issued_at, pg_catalog.clock_timestamp());
  else
    new.recipient_account_id := null;
    new.issued_at := null;
  end if;
  return new;
end;
$$;

revoke all on function app_private.guard_issued_organization_document()
  from public, anon, authenticated, service_role;
create trigger organization_documents_guard_issued
before update or delete on public.organization_documents
for each row execute function app_private.guard_issued_organization_document();

alter table public.organization_documents enable row level security;
alter table public.organization_documents force row level security;
revoke all on table public.organization_documents
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.organization_documents to service_role;

create function app_private.has_organization_document_permission(
  p_organization_id uuid,
  p_permission_code text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or p_organization_id is null
    or p_permission_code not in ('view', 'manage')
    or not exists (
      select 1 from public.user_accounts u
      where u.id = v_actor and u.status = 'active'
    )
  then
    return false;
  end if;

  if app_private.organization_actor_has_presidential_authority(p_organization_id) then
    return true;
  end if;

  -- The Secretary has administrative document rights. An activated Secretary
  -- Adjunct receives the same scope only during the explicit activation period.
  return exists (
    select 1
    from public.organization_memberships m
    join public.organization_office_assignments s
      on s.organization_id = m.organization_id
     and s.account_id = m.account_id
     and s.office_code = 'secretary'
     and s.status = 'active'
     and s.assigned_on <= current_date
    where m.organization_id = p_organization_id
      and m.account_id = v_actor
      and m.status = 'active'
      and m.joined_on <= current_date
  ) or exists (
    select 1
    from public.organization_memberships m
    join public.organization_adjunct_delegations d
      on d.organization_id = m.organization_id
     and d.adjunct_account_id = m.account_id
     and d.status = 'active'
    join public.organization_office_assignments titular
      on titular.id = d.titular_assignment_id
     and titular.organization_id = d.organization_id
     and titular.office_code = 'secretary'
     and titular.status = 'active'
     and titular.assigned_on <= current_date
    join public.organization_adjunct_activations activation
      on activation.delegation_id = d.id
     and activation.starts_at <= pg_catalog.statement_timestamp()
     and activation.ends_at is null
    where m.organization_id = p_organization_id
      and m.account_id = v_actor
      and m.status = 'active'
      and m.joined_on <= current_date
  );
end;
$$;

revoke all on function app_private.has_organization_document_permission(uuid,text)
  from public, anon, authenticated, service_role;

create function public.can_access_organization_document_storage(
  p_organization_id uuid,
  p_document_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.organization_documents d
      where d.id = p_document_id
        and d.organization_id = p_organization_id
        and (
          app_private.has_organization_document_permission(p_organization_id, 'view')
          or (
            d.scope = 'issued_to_archer'
            and d.recipient_account_id = auth.uid()
            and exists (
              select 1 from public.user_accounts u
              where u.id = auth.uid() and u.status = 'active'
            )
          )
        )
    );
$$;

create function public.can_upload_organization_document_storage(
  p_organization_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app_private.has_organization_document_permission(p_organization_id, 'manage');
$$;

create function public.can_delete_organization_document_storage(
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
    and exists (
      select 1 from public.organization_documents d
      where d.id = p_document_id
        and d.organization_id = p_organization_id
        and d.scope = 'internal'
    );
$$;

revoke all on function public.can_access_organization_document_storage(uuid,uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.can_upload_organization_document_storage(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.can_delete_organization_document_storage(uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.can_access_organization_document_storage(uuid,uuid) to authenticated;
grant execute on function public.can_upload_organization_document_storage(uuid) to authenticated;
grant execute on function public.can_delete_organization_document_storage(uuid,uuid) to authenticated;

insert into storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
values (
  'organization-documents',
  'organization-documents',
  false,
  20971520,
  array[
    'application/pdf',
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.oasis.opendocument.text',
    'application/vnd.oasis.opendocument.spreadsheet'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "Organization document owners and recipients can read files"
on storage.objects for select
to authenticated
using (
  bucket_id = 'organization-documents'
  and public.can_access_organization_document_storage(
    nullif((storage.foldername(name))[1], '')::uuid,
    nullif(storage.filename(name), '')::uuid
  )
);

create policy "Authorized Organization managers upload documents"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'organization-documents'
  and public.can_upload_organization_document_storage(
    nullif((storage.foldername(name))[1], '')::uuid
  )
  and storage.filename(name) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  and pg_catalog.array_length(storage.foldername(name), 1) = 1
);

create policy "Authorized Organization managers delete internal documents only"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'organization-documents'
  and public.can_delete_organization_document_storage(
    nullif((storage.foldername(name))[1], '')::uuid,
    nullif(storage.filename(name), '')::uuid
  )
);

comment on function app_private.has_organization_document_permission(uuid,text) is
  'Organization document permissions: President/delegated Vice-President and Secretary have full document administration rights; activated Secretary Adjunct receives the same rights.';
comment on function public.can_access_organization_document_storage(uuid,uuid) is
  'Private document download policy. Organization document managers can read Organization files; an Archer can read documents issued to their own account independently of current affiliation.';
comment on function public.can_delete_organization_document_storage(uuid,uuid) is
  'Storage deletion is restricted to internal documents. Issued Archer documents are permanently retained.';

commit;
