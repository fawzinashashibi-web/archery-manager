-- Private identity disambiguation fields for Archer profiles.
begin;

alter table public.archer_profiles
  add column date_of_birth date,
  add column public_identifier text not null default (
    'ARCH-' || pg_catalog.upper(
      pg_catalog.substr(pg_catalog.replace(pg_catalog.gen_random_uuid()::text,'-',''),1,16)
    )
  );

alter table public.archer_profiles
  add constraint archer_profiles_date_of_birth_minimum
    check (date_of_birth is null or date_of_birth >= date '1900-01-01'),
  add constraint archer_profiles_public_identifier_format
    check (public_identifier ~ '^ARCH-[0-9A-F]{16}$');

create unique index archer_profiles_public_identifier_idx
  on public.archer_profiles(public_identifier);

comment on column public.archer_profiles.date_of_birth is
  'Optional private identity-disambiguation detail. Never exposed publicly or to other archers by default.';
comment on column public.archer_profiles.public_identifier is
  'Opaque unique Archer reference. It is not an authentication credential and does not expose the internal account UUID.';

create or replace function public.get_my_archer_profile()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_status public.user_account_status;
  v_profile public.archer_profiles%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select p.* into v_profile from public.archer_profiles p where p.account_id=v_actor;
  if not found then
    return pg_catalog.jsonb_build_object(
      'first_name','','last_name','','city',null,'department',null,'country','France',
      'date_of_birth',null,'public_identifier',null
    );
  end if;
  return pg_catalog.jsonb_build_object(
    'first_name',v_profile.first_name,
    'last_name',v_profile.last_name,
    'city',v_profile.city,
    'department',v_profile.department,
    'country',v_profile.country,
    'date_of_birth',v_profile.date_of_birth,
    'public_identifier',v_profile.public_identifier
  );
end;
$$;

drop function public.save_my_archer_profile(text,text,text,text,text);
create function public.save_my_archer_profile(
  p_first_name text,
  p_last_name text,
  p_city text default null,
  p_department text default null,
  p_country text default 'France',
  p_date_of_birth date default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_status public.user_account_status;
  v_first_name text;
  v_last_name text;
  v_city text;
  v_department text;
  v_country text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  v_first_name:=pg_catalog.btrim(coalesce(p_first_name,''));
  v_last_name:=pg_catalog.btrim(coalesce(p_last_name,''));
  v_city:=nullif(pg_catalog.btrim(coalesce(p_city,'')),'');
  v_department:=nullif(pg_catalog.btrim(coalesce(p_department,'')),'');
  v_country:=pg_catalog.btrim(coalesce(p_country,''));
  if pg_catalog.char_length(v_first_name)<1 or pg_catalog.char_length(v_first_name)>100
    or pg_catalog.char_length(v_last_name)<1 or pg_catalog.char_length(v_last_name)>100
    or (v_city is not null and pg_catalog.char_length(v_city)>120)
    or (v_department is not null and pg_catalog.char_length(v_department)>120)
    or pg_catalog.char_length(v_country)<2 or pg_catalog.char_length(v_country)>100
    or (p_date_of_birth is not null and (p_date_of_birth<date '1900-01-01' or p_date_of_birth>current_date))
  then
    raise exception 'Invalid profile fields' using errcode='22023';
  end if;
  insert into public.archer_profiles(
    account_id,first_name,last_name,city,department,country,date_of_birth
  ) values (
    v_actor,v_first_name,v_last_name,v_city,v_department,v_country,p_date_of_birth
  )
  on conflict(account_id) do update set
    first_name=excluded.first_name,
    last_name=excluded.last_name,
    city=excluded.city,
    department=excluded.department,
    country=excluded.country,
    date_of_birth=excluded.date_of_birth;
end;
$$;

revoke all on function public.get_my_archer_profile() from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_profile(text,text,text,text,text,date) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_profile() to authenticated;
grant execute on function public.save_my_archer_profile(text,text,text,text,text,date) to authenticated;

commit;
