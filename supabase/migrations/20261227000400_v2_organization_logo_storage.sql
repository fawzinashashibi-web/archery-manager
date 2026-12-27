-- Organization logos: public read, organization-scoped writes by the President
-- or a Vice-president with an active presidential delegation.
begin;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('organization-logos', 'organization-logos', true, 5242880,
        array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create function public.can_manage_organization_public_logo(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1 from public.user_accounts u
      where u.id = auth.uid() and u.status = 'active'
    )
    and app_private.organization_actor_has_presidential_authority(p_organization_id);
$$;

revoke all on function public.can_manage_organization_public_logo(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.can_manage_organization_public_logo(uuid) to authenticated;

create policy "Public can view organization logos"
on storage.objects for select
to public
using (bucket_id = 'organization-logos');

create policy "Organization authorities upload logos"
on storage.objects for insert
to authenticated
with check (
  bucket_id = 'organization-logos'
  and storage.filename(name) = 'logo'
  and public.can_manage_organization_public_logo(
    nullif((storage.foldername(name))[1], '')::uuid
  )
);

create policy "Organization authorities replace logos"
on storage.objects for update
to authenticated
using (
  bucket_id = 'organization-logos'
  and storage.filename(name) = 'logo'
  and public.can_manage_organization_public_logo(
    nullif((storage.foldername(name))[1], '')::uuid
  )
)
with check (
  bucket_id = 'organization-logos'
  and storage.filename(name) = 'logo'
  and public.can_manage_organization_public_logo(
    nullif((storage.foldername(name))[1], '')::uuid
  )
);

create policy "Organization authorities delete logos"
on storage.objects for delete
to authenticated
using (
  bucket_id = 'organization-logos'
  and storage.filename(name) = 'logo'
  and public.can_manage_organization_public_logo(
    nullif((storage.foldername(name))[1], '')::uuid
  )
);

comment on function public.can_manage_organization_public_logo(uuid) is
  'Storage policy helper: only an active President or currently delegated Vice-president may manage that Organization logo.';

commit;
