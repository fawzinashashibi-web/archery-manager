-- Allow authorized membership administrators to correct organization-owned local records.
-- Personal account links are deliberately excluded from this RPC.
begin;

create or replace function public.update_organization_local_member_record(
  p_organization_id uuid,
  p_record_id uuid,
  p_first_name text,
  p_last_name text,
  p_email text default null,
  p_phone text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_first text := pg_catalog.btrim(coalesce(p_first_name, ''));
  v_last text := pg_catalog.btrim(coalesce(p_last_name, ''));
  v_email text := nullif(pg_catalog.btrim(coalesce(p_email, '')), '');
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  v_record public.organization_member_records%rowtype;
  v_changed_fields text[];
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;

  if not app_private.has_organization_member_space_access(p_organization_id, v_actor)
    or not (
      app_private.organization_actor_has_presidential_authority(p_organization_id)
      or app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor)
    ) then
    raise exception 'Only an authorized President or Secretary may update local member records'
      using errcode = '42501';
  end if;

  if v_first = '' or pg_catalog.char_length(v_first) > 120
    or v_last = '' or pg_catalog.char_length(v_last) > 120 then
    raise exception 'First and last names are required and must not exceed 120 characters'
      using errcode = '22023';
  end if;
  if v_email is not null and pg_catalog.char_length(v_email) > 320 then
    raise exception 'Email must not exceed 320 characters' using errcode = '22023';
  end if;
  if v_phone is not null and pg_catalog.char_length(v_phone) > 40 then
    raise exception 'Phone must not exceed 40 characters' using errcode = '22023';
  end if;

  select r.* into v_record
  from public.organization_member_records r
  where r.id = p_record_id
    and r.organization_id = p_organization_id
    and r.linked_account_id is null
  for update;

  if not found then
    raise exception 'Local member record not found or no longer locally managed'
      using errcode = 'P0002';
  end if;

  v_changed_fields := pg_catalog.array_remove(array[
    case when v_record.first_name is distinct from v_first then 'first_name' end,
    case when v_record.last_name is distinct from v_last then 'last_name' end,
    case when v_record.email is distinct from v_email then 'email' end,
    case when v_record.phone is distinct from v_phone then 'phone' end
  ]::text[], null);

  if pg_catalog.cardinality(v_changed_fields) = 0 then
    return true;
  end if;

  update public.organization_member_records
  set first_name = v_first,
      last_name = v_last,
      email = v_email,
      phone = v_phone
  where id = p_record_id;

  perform app_private.write_audit_event(
    v_actor,
    'organization.local_member_record_updated',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'member_record_id', p_record_id,
      'changed_fields', pg_catalog.to_jsonb(v_changed_fields)
    ),
    null
  );

  return true;
end;
$$;

revoke all on function public.update_organization_local_member_record(uuid,uuid,text,text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_organization_local_member_record(uuid,uuid,text,text,text,text)
  to authenticated;

comment on function public.update_organization_local_member_record(uuid,uuid,text,text,text,text) is
  'Updates identity and contact fields on an organization-owned local member record; cannot modify records linked to personal Archer accounts.';

commit;
