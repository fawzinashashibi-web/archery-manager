-- Local organization member records can exist without personal Archer accounts.
-- Access remains behind narrowly scoped RPCs; authenticated clients never get
-- direct table privileges.
begin;

create or replace function public.list_organization_local_member_records(
  p_organization_id uuid
)
returns table (
  record_id uuid,
  first_name text,
  last_name text,
  email text,
  phone text,
  joined_on date,
  linked_account_id uuid,
  is_effective boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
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
    raise exception 'Only an authorized President or Secretary may consult local member records'
      using errcode = '42501';
  end if;

  return query
    select r.id, r.first_name, r.last_name, r.email, r.phone,
      p.joined_on, r.linked_account_id, p.joined_on <= current_date
    from public.organization_member_records r
    join public.organization_member_periods p
      on p.member_record_id = r.id and p.status = 'active'
    where r.organization_id = p_organization_id
      and r.linked_account_id is null
    order by p.joined_on desc, pg_catalog.lower(r.last_name), pg_catalog.lower(r.first_name);
end;
$$;

create or replace function public.create_organization_local_member_record(
  p_organization_id uuid,
  p_first_name text,
  p_last_name text,
  p_email text default null,
  p_phone text default null,
  p_joined_on date default current_date
)
returns uuid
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
  v_record_id uuid;
  v_period_id uuid;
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
    raise exception 'Only an authorized President or Secretary may create local member records'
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
  if p_joined_on is null then
    raise exception 'A membership effective date is required' using errcode = '22023';
  end if;

  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  insert into public.organization_member_records (
    organization_id, first_name, last_name, email, phone, created_by_account_id
  ) values (
    p_organization_id, v_first, v_last, v_email, v_phone, v_actor
  ) returning id into v_record_id;

  insert into public.organization_member_periods (
    member_record_id, joined_on, status
  ) values (
    v_record_id, p_joined_on, 'active'
  ) returning id into v_period_id;

  insert into public.organization_member_record_events (
    member_record_id, period_id, event_type, effective_on,
    actor_account_id, source_kind, metadata
  ) values (
    v_record_id, v_period_id, 'membership_recorded', p_joined_on,
    v_actor, 'administrative_record',
    pg_catalog.jsonb_build_object('record_created_without_personal_account', true)
  );

  perform app_private.write_audit_event(
    v_actor,
    'organization.local_member_record_created',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'member_record_id', v_record_id,
      'linked_personal_account', false,
      'effective_on', p_joined_on
    ),
    null
  );

  return v_record_id;
end;
$$;

revoke all on function public.list_organization_local_member_records(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.create_organization_local_member_record(uuid,text,text,text,text,date)
  from public, anon, authenticated, service_role;
grant execute on function public.list_organization_local_member_records(uuid)
  to authenticated;
grant execute on function public.create_organization_local_member_record(uuid,text,text,text,text,date)
  to authenticated;

comment on function public.list_organization_local_member_records(uuid) is
  'Lists local organization member records without a linked personal Archer account for authorized membership administrators.';
comment on function public.create_organization_local_member_record(uuid,text,text,text,text,date) is
  'Creates an organization-owned local member record and first membership period. It never creates a personal Archer account.';

commit;
