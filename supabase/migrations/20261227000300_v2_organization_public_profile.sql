-- Archery Manager V2 — Lot 1
-- Organization public identity and owner-controlled optional contact visibility.
-- Drafts remain private: the public RPC only returns verified organizations.

begin;

create table public.organization_public_profiles (
  organization_id uuid primary key
    references public.organizations(id) on delete restrict,
  acronym text not null,
  initials text not null,
  city text not null,
  current_president_name text not null,
  public_contact_email text not null,
  logo_url text,
  public_phone text,
  website text,
  description text,
  phone_is_public boolean not null default false,
  website_is_public boolean not null default false,
  description_is_public boolean not null default false,
  updated_by_account_id uuid not null
    references public.user_accounts(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint organization_public_profiles_acronym_check
    check (acronym = pg_catalog.btrim(acronym) and pg_catalog.char_length(acronym) between 1 and 32),
  constraint organization_public_profiles_initials_check
    check (initials = pg_catalog.btrim(initials) and pg_catalog.char_length(initials) between 1 and 12),
  constraint organization_public_profiles_city_check
    check (city = pg_catalog.btrim(city) and pg_catalog.char_length(city) between 2 and 120),
  constraint organization_public_profiles_president_check
    check (current_president_name = pg_catalog.btrim(current_president_name) and pg_catalog.char_length(current_president_name) between 2 and 160),
  constraint organization_public_profiles_email_check
    check (public_contact_email = pg_catalog.btrim(public_contact_email) and public_contact_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  constraint organization_public_profiles_logo_url_check
    check (logo_url is null or (logo_url ~* '^https://[^[:space:]]+$' and pg_catalog.char_length(logo_url) <= 2048)),
  constraint organization_public_profiles_phone_check
    check (public_phone is null or pg_catalog.char_length(pg_catalog.btrim(public_phone)) between 3 and 40),
  constraint organization_public_profiles_website_check
    check (website is null or (website ~* '^https://[^[:space:]]+$' and pg_catalog.char_length(website) <= 2048)),
  constraint organization_public_profiles_description_check
    check (description is null or pg_catalog.char_length(description) <= 3000)
);

create index organization_public_profiles_updated_idx
  on public.organization_public_profiles(updated_at desc);

create trigger organization_public_profiles_set_updated_at
before update on public.organization_public_profiles
for each row execute function app_private.set_updated_at();

alter table public.organization_public_profiles enable row level security;
alter table public.organization_public_profiles force row level security;
revoke all on table public.organization_public_profiles
  from public, anon, authenticated, service_role;

create function public.get_my_organization_public_profile(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_profile public.organization_public_profiles%rowtype;
begin
  if v_actor is null or not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Organization profile access denied' using errcode = '42501';
  end if;

  select * into v_profile
  from public.organization_public_profiles
  where organization_id = p_organization_id;

  if not found then
    return pg_catalog.jsonb_build_object(
      'organization_id', p_organization_id,
      'acronym', '', 'initials', '', 'city', '',
      'current_president_name', '', 'public_contact_email', '',
      'logo_url', null, 'public_phone', null, 'website', null, 'description', null,
      'phone_is_public', false, 'website_is_public', false, 'description_is_public', false
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'organization_id', v_profile.organization_id,
    'acronym', v_profile.acronym,
    'initials', v_profile.initials,
    'city', v_profile.city,
    'current_president_name', v_profile.current_president_name,
    'public_contact_email', v_profile.public_contact_email,
    'logo_url', v_profile.logo_url,
    'public_phone', v_profile.public_phone,
    'website', v_profile.website,
    'description', v_profile.description,
    'phone_is_public', v_profile.phone_is_public,
    'website_is_public', v_profile.website_is_public,
    'description_is_public', v_profile.description_is_public
  );
end;
$$;

create function public.save_my_organization_public_profile(
  p_organization_id uuid,
  p_acronym text,
  p_initials text,
  p_city text,
  p_current_president_name text,
  p_public_contact_email text,
  p_logo_url text default null,
  p_public_phone text default null,
  p_website text default null,
  p_description text default null,
  p_phone_is_public boolean default false,
  p_website_is_public boolean default false,
  p_description_is_public boolean default false
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null
    or not exists (select 1 from public.user_accounts u where u.id = v_actor and u.status = 'active')
    or not app_private.organization_actor_has_presidential_authority(p_organization_id)
  then
    raise exception 'Organization profile update denied' using errcode = '42501';
  end if;

  if p_acronym is null or pg_catalog.char_length(pg_catalog.btrim(p_acronym)) not between 1 and 32
    or p_initials is null or pg_catalog.char_length(pg_catalog.btrim(p_initials)) not between 1 and 12
    or p_city is null or pg_catalog.char_length(pg_catalog.btrim(p_city)) not between 2 and 120
    or p_current_president_name is null or pg_catalog.char_length(pg_catalog.btrim(p_current_president_name)) not between 2 and 160
    or p_public_contact_email is null
    or p_public_contact_email !~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
    or (p_logo_url is not null and (p_logo_url !~* '^https://[^[:space:]]+$' or pg_catalog.char_length(p_logo_url) > 2048))
    or (p_public_phone is not null and pg_catalog.char_length(pg_catalog.btrim(p_public_phone)) not between 3 and 40)
    or (p_website is not null and (p_website !~* '^https://[^[:space:]]+$' or pg_catalog.char_length(p_website) > 2048))
    or (p_description is not null and pg_catalog.char_length(p_description) > 3000)
  then
    raise exception 'Invalid organization public profile values' using errcode = '22023';
  end if;

  insert into public.organization_public_profiles (
    organization_id, acronym, initials, city, current_president_name,
    public_contact_email, logo_url, public_phone, website, description,
    phone_is_public, website_is_public, description_is_public, updated_by_account_id
  ) values (
    p_organization_id, pg_catalog.btrim(p_acronym), pg_catalog.btrim(p_initials),
    pg_catalog.btrim(p_city), pg_catalog.btrim(p_current_president_name),
    pg_catalog.btrim(p_public_contact_email), nullif(pg_catalog.btrim(p_logo_url), ''),
    nullif(pg_catalog.btrim(p_public_phone), ''), nullif(pg_catalog.btrim(p_website), ''),
    nullif(pg_catalog.btrim(p_description), ''), coalesce(p_phone_is_public, false),
    coalesce(p_website_is_public, false), coalesce(p_description_is_public, false), v_actor
  )
  on conflict (organization_id) do update set
    acronym = excluded.acronym,
    initials = excluded.initials,
    city = excluded.city,
    current_president_name = excluded.current_president_name,
    public_contact_email = excluded.public_contact_email,
    logo_url = excluded.logo_url,
    public_phone = excluded.public_phone,
    website = excluded.website,
    description = excluded.description,
    phone_is_public = excluded.phone_is_public,
    website_is_public = excluded.website_is_public,
    description_is_public = excluded.description_is_public,
    updated_by_account_id = excluded.updated_by_account_id;

  perform app_private.write_audit_event(
    v_actor, 'organization.public_profile_updated', 'organization',
    p_organization_id, 'success',
    pg_catalog.jsonb_build_object(
      'phone_is_public', coalesce(p_phone_is_public, false),
      'website_is_public', coalesce(p_website_is_public, false),
      'description_is_public', coalesce(p_description_is_public, false)
    ), null
  );
end;
$$;

create function public.get_public_organization_profile(p_organization_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
    'organization_id', o.id,
    'display_name', o.display_name,
    'acronym', p.acronym,
    'initials', p.initials,
    'city', p.city,
    'current_president_name', p.current_president_name,
    'public_contact_email', p.public_contact_email,
    'logo_url', p.logo_url,
    'public_phone', case when p.phone_is_public then p.public_phone else null end,
    'website', case when p.website_is_public then p.website else null end,
    'description', case when p.description_is_public then p.description else null end
  )
  from public.organizations o
  join public.organization_public_profiles p on p.organization_id = o.id
  where o.id = p_organization_id
    and o.verification_status = 'verified';
$$;

revoke all on function public.get_my_organization_public_profile(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.save_my_organization_public_profile(uuid,text,text,text,text,text,text,text,text,text,boolean,boolean,boolean)
  from public, anon, authenticated, service_role;
revoke all on function public.get_public_organization_profile(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_organization_public_profile(uuid) to authenticated;
grant execute on function public.save_my_organization_public_profile(uuid,text,text,text,text,text,text,text,text,text,boolean,boolean,boolean) to authenticated;
grant execute on function public.get_public_organization_profile(uuid) to anon, authenticated;

comment on table public.organization_public_profiles is
  'Owner-managed public identity and contact fields. Required identity is always public after verification; optional phone, website and description are individually opt-in.';
comment on function public.get_public_organization_profile(uuid) is
  'Returns public identity only for verified organizations; optional contact fields are omitted unless explicitly enabled by the organization owner. Drafts are never exposed.';

commit;
