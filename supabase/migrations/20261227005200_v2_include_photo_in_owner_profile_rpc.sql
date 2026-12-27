-- Include the owner's photo path in the private self-profile RPC.
begin;

create or replace function public.get_my_archer_profile()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_status public.user_account_status;
  v_profile public.archer_profiles%rowtype;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id = v_actor;
  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;

  select p.* into v_profile from public.archer_profiles p where p.account_id = v_actor;
  if not found then
    return pg_catalog.jsonb_build_object(
      'first_name', '', 'last_name', '', 'city', null, 'department', null,
      'country', 'France', 'date_of_birth', null, 'public_identifier', null,
      'profile_photo_path', null
    );
  end if;

  return pg_catalog.jsonb_build_object(
    'first_name', v_profile.first_name,
    'last_name', v_profile.last_name,
    'city', v_profile.city,
    'department', v_profile.department,
    'country', v_profile.country,
    'date_of_birth', v_profile.date_of_birth,
    'public_identifier', v_profile.public_identifier,
    'profile_photo_path', v_profile.profile_photo_path
  );
end;
$$;

revoke all on function public.get_my_archer_profile() from public, anon, authenticated, service_role;
grant execute on function public.get_my_archer_profile() to authenticated;
commit;
