-- Organization officers may consult the private Archer details needed for membership administration.
-- These details remain excluded from public and other-Archer audiences unless the owner consents.
begin;

alter table public.archer_profiles
  add column profile_photo_path text,
  add constraint archer_profiles_profile_photo_path_length
    check (profile_photo_path is null or pg_catalog.char_length(profile_photo_path) <= 1024);

create table public.archer_federation_licenses (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  account_id uuid not null references public.user_accounts(id) on delete cascade,
  federation_name text not null,
  license_number text not null,
  season text,
  status text not null default 'active',
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint archer_federation_licenses_federation_name_length
    check (pg_catalog.char_length(pg_catalog.btrim(federation_name)) between 2 and 160),
  constraint archer_federation_licenses_number_length
    check (pg_catalog.char_length(pg_catalog.btrim(license_number)) between 1 and 100),
  constraint archer_federation_licenses_season_length
    check (season is null or pg_catalog.char_length(season) <= 40),
  constraint archer_federation_licenses_status_check
    check (status in ('active','inactive','expired')),
  constraint archer_federation_licenses_owner_federation_number_unique
    unique (account_id, federation_name, license_number)
);

create index archer_federation_licenses_account_idx
  on public.archer_federation_licenses(account_id, status, federation_name);

create trigger archer_federation_licenses_set_updated_at
before update on public.archer_federation_licenses
for each row execute function app_private.set_updated_at();

alter table public.archer_federation_licenses enable row level security;
alter table public.archer_federation_licenses force row level security;
revoke all on table public.archer_federation_licenses from public, anon, authenticated, service_role;

create function public.get_my_archer_federation_licenses()
returns table (
  license_id uuid,
  federation_name text,
  license_number text,
  season text,
  status text
)
language sql stable security definer set search_path = ''
as $$
  select l.id,l.federation_name,l.license_number,l.season,l.status
  from public.archer_federation_licenses l
  join public.user_accounts u on u.id=l.account_id and u.status='active'
  where l.account_id=auth.uid()
  order by l.federation_name,l.season desc nulls last;
$$;

create function public.save_my_archer_federation_license(
  p_license_id uuid default null,
  p_federation_name text default null,
  p_license_number text default null,
  p_season text default null,
  p_status text default 'active'
)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid:=auth.uid();
  v_id uuid;
  v_federation text:=pg_catalog.btrim(coalesce(p_federation_name,''));
  v_number text:=pg_catalog.btrim(coalesce(p_license_number,''));
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
  ) then raise exception 'An active personal account is required' using errcode='42501'; end if;
  if pg_catalog.char_length(v_federation) not between 2 and 160
    or pg_catalog.char_length(v_number) not between 1 and 100
    or (p_season is not null and pg_catalog.char_length(p_season)>40)
    or p_status not in ('active','inactive','expired') then
    raise exception 'Invalid federation license details' using errcode='22023';
  end if;
  if p_license_id is null then
    insert into public.archer_federation_licenses(account_id,federation_name,license_number,season,status)
    values(v_actor,v_federation,v_number,nullif(pg_catalog.btrim(coalesce(p_season,'')),''),p_status)
    returning id into v_id;
  else
    update public.archer_federation_licenses
    set federation_name=v_federation,license_number=v_number,
        season=nullif(pg_catalog.btrim(coalesce(p_season,'')),''),
        status=p_status
    where id=p_license_id and account_id=v_actor
    returning id into v_id;
    if v_id is null then raise exception 'License not found' using errcode='P0002'; end if;
  end if;
  return v_id;
end;
$$;

create function public.delete_my_archer_federation_license(p_license_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1 from public.user_accounts u where u.id=auth.uid() and u.status='active'
  ) then raise exception 'An active personal account is required' using errcode='42501'; end if;
  delete from public.archer_federation_licenses
  where id=p_license_id and account_id=auth.uid();
  if not found then raise exception 'License not found' using errcode='P0002'; end if;
end;
$$;

create function public.get_organization_member_private_profile(
  p_organization_id uuid,
  p_member_account_id uuid
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid:=auth.uid();
  v_result jsonb;
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
  ) then raise exception 'An active personal account is required' using errcode='42501'; end if;

  if not (
    app_private.organization_actor_has_presidential_authority(p_organization_id)
    or app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor)
    or app_private.has_organization_financial_permission(p_organization_id,'view')
  ) then
    raise exception 'The caller cannot consult private member administration data' using errcode='42501';
  end if;

  if not exists (
    select 1 from public.organization_memberships m
    join public.user_accounts u on u.id=m.account_id and u.status='active'
    where m.organization_id=p_organization_id
      and m.account_id=p_member_account_id
      and m.status='active' and m.joined_on<=current_date
  ) then raise exception 'Active organization membership not found' using errcode='P0002'; end if;

  select pg_catalog.jsonb_build_object(
    'account_id',p_member_account_id,
    'email',au.email,
    'date_of_birth',p.date_of_birth,
    'profile_photo_path',p.profile_photo_path,
    'federation_licenses',coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'federation_name',l.federation_name,
        'license_number',l.license_number,
        'season',l.season,
        'status',l.status
      ) order by l.federation_name,l.season desc nulls last)
      from public.archer_federation_licenses l
      where l.account_id=p_member_account_id
    ),'[]'::jsonb)
  ) into v_result
  from auth.users au
  left join public.archer_profiles p on p.account_id=au.id
  where au.id=p_member_account_id;

  if v_result is null then raise exception 'Member profile not found' using errcode='P0002'; end if;
  return v_result;
end;
$$;

revoke all on function public.get_my_archer_federation_licenses() from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_federation_license(uuid,text,text,text,text) from public,anon,authenticated,service_role;
revoke all on function public.delete_my_archer_federation_license(uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_organization_member_private_profile(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_federation_licenses() to authenticated;
grant execute on function public.save_my_archer_federation_license(uuid,text,text,text,text) to authenticated;
grant execute on function public.delete_my_archer_federation_license(uuid) to authenticated;
grant execute on function public.get_organization_member_private_profile(uuid,uuid) to authenticated;

comment on table public.archer_federation_licenses is
  'Owner-managed federation license identifiers. Private by default; readable by authorized officers of each active affiliated Organization for membership administration.';
comment on function public.get_organization_member_private_profile(uuid,uuid) is
  'Returns email, birth date, profile photo path and federation license details only to the active President/delegated Vice-President, Secretary/activated Secretary Adjunct or Treasurer/activated Treasurer Adjunct of an Organization where the subject has an active membership.';
commit;
