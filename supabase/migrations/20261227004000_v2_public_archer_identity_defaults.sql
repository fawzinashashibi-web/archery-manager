-- Restore the agreed public identity card defaults for registered Archers.
begin;

-- Existing Archer profiles receive the same public-by-default identity card.
insert into public.archer_profile_visibility(account_id, field_key, enabled_audiences)
select p.account_id, fields.field_key, array['public','other_archers']::text[]
from public.archer_profiles p
cross join (values ('first_name'),('last_name'),('city')) as fields(field_key)
on conflict (account_id, field_key) do update
set enabled_audiences = excluded.enabled_audiences,
    updated_at = pg_catalog.now();

-- A contact email is never exposed publicly or to other Archers.
update public.archer_profile_visibility
set enabled_audiences = case
  when 'affiliated_organization' = any(enabled_audiences)
    then array['affiliated_organization']::text[]
  else '{}'::text[]
end,
updated_at = pg_catalog.now()
where field_key = 'contact_email';

create function app_private.initialize_archer_profile_visibility()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.archer_profile_visibility(account_id, field_key, enabled_audiences)
  values
    (new.account_id, 'first_name', array['public','other_archers']::text[]),
    (new.account_id, 'last_name', array['public','other_archers']::text[]),
    (new.account_id, 'city', array['public','other_archers']::text[])
  on conflict (account_id, field_key) do nothing;
  return new;
end;
$$;

create trigger archer_profiles_initialize_visibility
after insert on public.archer_profiles
for each row execute function app_private.initialize_archer_profile_visibility();

create or replace function public.save_my_archer_profile_visibility(p_preferences jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_status public.user_account_status;
  v_key text;
  v_audiences jsonb;
  v_allowed text[];
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_preferences is null or pg_catalog.jsonb_typeof(p_preferences) <> 'object' then
    raise exception 'Invalid visibility preferences' using errcode='22023';
  end if;

  for v_key, v_audiences in select key, value from pg_catalog.jsonb_each(p_preferences)
  loop
    if v_key not in ('first_name','last_name','city','department','country','contact_email')
      or pg_catalog.jsonb_typeof(v_audiences) <> 'array'
    then raise exception 'Invalid visibility field' using errcode='22023'; end if;

    v_allowed := case
      when v_key='contact_email' then array['affiliated_organization']::text[]
      when v_key in ('first_name','last_name','city') then array['public','other_archers']::text[]
      else array['public','other_archers']::text[]
    end;

    if exists (
      select 1 from pg_catalog.jsonb_array_elements(v_audiences) a
      where pg_catalog.jsonb_typeof(a) <> 'string'
        or not ((a #>> '{}') = any(v_allowed))
    ) or (
      select pg_catalog.count(*) from pg_catalog.jsonb_array_elements(v_audiences)
    ) <> (
      select pg_catalog.count(distinct a #>> '{}') from pg_catalog.jsonb_array_elements(v_audiences) a
    ) then
      raise exception 'Invalid visibility audience' using errcode='22023';
    end if;

    insert into public.archer_profile_visibility(account_id,field_key,enabled_audiences)
    select v_actor,v_key,coalesce(array_agg(item.value), '{}'::text[])
    from pg_catalog.jsonb_array_elements_text(v_audiences) as item(value)
    on conflict(account_id,field_key) do update
      set enabled_audiences=excluded.enabled_audiences, updated_at=pg_catalog.now();
  end loop;
end;
$$;

revoke all on function public.save_my_archer_profile_visibility(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_my_archer_profile_visibility(jsonb) to authenticated;

comment on function app_private.initialize_archer_profile_visibility() is
  'Initializes the registered Archer public identity card with public name and city defaults; email remains private.';

comment on table public.archer_profiles is
  'Personal Archer profile. First name, last name and city are publicly discoverable by default; all other profile data remains restricted unless explicitly authorized.';
comment on column public.archer_profiles.first_name is
  'Public identity-card field by default; the owner may change its audience visibility.';
comment on column public.archer_profiles.last_name is
  'Public identity-card field by default; the owner may change its audience visibility.';
comment on column public.archer_profiles.city is
  'Public identity-card field by default; the owner may change its audience visibility.';
commit;
