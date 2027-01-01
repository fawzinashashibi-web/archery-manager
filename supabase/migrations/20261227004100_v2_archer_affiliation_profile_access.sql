-- Expand Archer profile visibility preferences for consented display of sensitive profile fields.
begin;

alter table public.archer_profile_visibility
  drop constraint archer_profile_visibility_field_key;
alter table public.archer_profile_visibility
  add constraint archer_profile_visibility_field_key check (
    field_key in (
      'first_name','last_name','city','department','country',
      'contact_email','birth_date','profile_photo','license_numbers'
    )
  );

-- Existing email preferences may never expose the address beyond an affiliated organization.
update public.archer_profile_visibility
set enabled_audiences = case
  when 'affiliated_organization' = any(enabled_audiences)
    then array['affiliated_organization']::text[]
  else '{}'::text[]
end,
updated_at = pg_catalog.now()
where field_key = 'contact_email';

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
    if v_key not in (
      'first_name','last_name','city','department','country',
      'birth_date','profile_photo','license_numbers'
    ) or pg_catalog.jsonb_typeof(v_audiences) <> 'array'
    then raise exception 'Invalid visibility field' using errcode='22023'; end if;

    v_allowed := array['public','other_archers']::text[];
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

comment on function public.save_my_archer_profile_visibility(jsonb) is
  'Stores only owner-consented public/other-Archer display choices. Affiliated organizations have purpose-limited mandatory access to email, photo, birth date and federation license details outside these display preferences.';
commit;
