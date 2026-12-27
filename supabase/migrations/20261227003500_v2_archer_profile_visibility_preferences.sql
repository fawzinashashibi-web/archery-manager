-- Persist explicit, per-field Archer profile visibility choices.
begin;

create table public.archer_profile_visibility (
  account_id uuid not null references public.user_accounts(id) on delete cascade,
  field_key text not null,
  enabled_audiences text[] not null default '{}',
  updated_at timestamptz not null default pg_catalog.now(),
  primary key (account_id, field_key),
  constraint archer_profile_visibility_field_key check (
    field_key in ('first_name','last_name','city','department','country','contact_email')
  ),
  constraint archer_profile_visibility_audiences check (
    enabled_audiences <@ array['public','other_archers','affiliated_organization']::text[]
    and pg_catalog.cardinality(enabled_audiences) = (
      select pg_catalog.count(distinct audience)::integer
      from pg_catalog.unnest(enabled_audiences) audience
    )
  )
);

alter table public.archer_profile_visibility enable row level security;
alter table public.archer_profile_visibility force row level security;
revoke all on table public.archer_profile_visibility from public, anon, authenticated, service_role;

create function public.get_my_archer_profile_visibility()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_status public.user_account_status;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select coalesce(pg_catalog.jsonb_object_agg(v.field_key, to_jsonb(v.enabled_audiences)), '{}'::jsonb)
    into v_result
  from public.archer_profile_visibility v
  where v.account_id=v_actor;
  return v_result;
end;
$$;

create function public.save_my_archer_profile_visibility(p_preferences jsonb)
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

    v_allowed := case when v_key='contact_email'
      then array['public','other_archers','affiliated_organization']::text[]
      else array['public','other_archers']::text[] end;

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
    select v_actor,v_key,coalesce(array_agg(audience), '{}'::text[])
    from pg_catalog.jsonb_array_elements_text(v_audiences) audience
    on conflict(account_id,field_key) do update
      set enabled_audiences=excluded.enabled_audiences, updated_at=pg_catalog.now();
  end loop;
end;
$$;

revoke all on function public.get_my_archer_profile_visibility() from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_profile_visibility(jsonb) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_profile_visibility() to authenticated;
grant execute on function public.save_my_archer_profile_visibility(jsonb) to authenticated;

comment on table public.archer_profile_visibility is
  'Owner-controlled profile display preferences. Empty or absent preferences keep each field private.';
commit;
