-- Archery Manager V2
-- First functional Archer-space slice: a private, self-managed personal profile.
-- Public directory visibility and contact sharing remain disabled until their
-- consent and discovery workflows are implemented.

begin;

create table public.archer_profiles (
  account_id uuid primary key
    references public.user_accounts(id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  city text,
  department text,
  country text not null default 'France',
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint archer_profiles_first_name_length
    check (pg_catalog.char_length(first_name) <= 100),
  constraint archer_profiles_last_name_length
    check (pg_catalog.char_length(last_name) <= 100),
  constraint archer_profiles_city_length
    check (city is null or pg_catalog.char_length(city) <= 120),
  constraint archer_profiles_department_length
    check (department is null or pg_catalog.char_length(department) <= 120),
  constraint archer_profiles_country_length
    check (pg_catalog.char_length(country) between 2 and 100)
);

comment on table public.archer_profiles is
  'Private personal Archer profile. No public directory or organization access is granted by this record.';
comment on column public.archer_profiles.account_id is
  'The profile owner; derived exclusively from auth.uid() by exposed RPCs.';
comment on column public.archer_profiles.first_name is
  'Private profile first name. Public display requires a separate future consent workflow.';

create trigger archer_profiles_set_updated_at
before update on public.archer_profiles
for each row execute function app_private.set_updated_at();

alter table public.archer_profiles enable row level security;
alter table public.archer_profiles force row level security;
revoke all on table public.archer_profiles from public, anon, authenticated, service_role;

create function public.get_my_archer_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_status public.user_account_status;
  v_profile public.archer_profiles%rowtype;
begin
  v_actor := auth.uid();
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select ua.status into v_status
  from public.user_accounts ua
  where ua.id = v_actor;

  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;

  select p.* into v_profile
  from public.archer_profiles p
  where p.account_id = v_actor;

  if not found then
    return pg_catalog.jsonb_build_object(
      'first_name', '',
      'last_name', '',
      'city', null,
      'department', null,
      'country', 'France'
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'first_name', v_profile.first_name,
    'last_name', v_profile.last_name,
    'city', v_profile.city,
    'department', v_profile.department,
    'country', v_profile.country
  );
end;
$$;

create function public.save_my_archer_profile(
  p_first_name text,
  p_last_name text,
  p_city text default null,
  p_department text default null,
  p_country text default 'France'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_status public.user_account_status;
  v_first_name text;
  v_last_name text;
  v_city text;
  v_department text;
  v_country text;
begin
  v_actor := auth.uid();
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select ua.status into v_status
  from public.user_accounts ua
  where ua.id = v_actor;

  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;

  v_first_name := pg_catalog.btrim(coalesce(p_first_name, ''));
  v_last_name := pg_catalog.btrim(coalesce(p_last_name, ''));
  v_city := nullif(pg_catalog.btrim(coalesce(p_city, '')), '');
  v_department := nullif(pg_catalog.btrim(coalesce(p_department, '')), '');
  v_country := pg_catalog.btrim(coalesce(p_country, ''));

  if pg_catalog.char_length(v_first_name) < 1 or pg_catalog.char_length(v_first_name) > 100
    or pg_catalog.char_length(v_last_name) < 1 or pg_catalog.char_length(v_last_name) > 100
    or (v_city is not null and pg_catalog.char_length(v_city) > 120)
    or (v_department is not null and pg_catalog.char_length(v_department) > 120)
    or pg_catalog.char_length(v_country) < 2 or pg_catalog.char_length(v_country) > 100
  then
    raise exception 'Invalid profile fields' using errcode = '22023';
  end if;

  insert into public.archer_profiles (
    account_id, first_name, last_name, city, department, country
  ) values (
    v_actor, v_first_name, v_last_name, v_city, v_department, v_country
  )
  on conflict (account_id) do update set
    first_name = excluded.first_name,
    last_name = excluded.last_name,
    city = excluded.city,
    department = excluded.department,
    country = excluded.country;
end;
$$;

revoke all on function public.get_my_archer_profile() from public, anon, authenticated, service_role;
revoke all on function public.save_my_archer_profile(text,text,text,text,text) from public, anon, authenticated, service_role;
grant execute on function public.get_my_archer_profile() to authenticated;
grant execute on function public.save_my_archer_profile(text,text,text,text,text) to authenticated;

comment on function public.get_my_archer_profile() is
  'Returns only the authenticated active account own private Archer profile.';
comment on function public.save_my_archer_profile(text,text,text,text,text) is
  'Creates or updates only the authenticated active account own private Archer profile.';

commit;
