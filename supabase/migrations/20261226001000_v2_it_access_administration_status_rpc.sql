-- Read-only status RPC for the President-controlled IT access authorization.
begin;

create function public.get_organization_it_access_administration_status(
  p_organization_id uuid
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_authorization_id uuid;
  v_it_manager_account_id uuid;
  v_authorized_at timestamptz;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;

  if not app_private.organization_actor_has_presidential_authority(p_organization_id)
    and not app_private.organization_it_manager_has_access_administration_authorization(p_organization_id)
  then
    raise exception 'Not authorized to inspect IT access-administration status'
      using errcode='42501';
  end if;

  select a.id,a.it_manager_account_id,a.authorized_at
    into v_authorization_id,v_it_manager_account_id,v_authorized_at
  from public.organization_it_access_administration_authorizations a
  join public.organization_office_assignments assignment
    on assignment.id=a.it_manager_assignment_id
   and assignment.status='active'
   and assignment.office_code='it_manager'
   and assignment.account_id=a.it_manager_account_id
  join public.organization_memberships membership
    on membership.organization_id=a.organization_id
   and membership.account_id=a.it_manager_account_id
   and membership.status='active'
   and membership.joined_on<=current_date
  join public.user_accounts account
    on account.id=a.it_manager_account_id and account.status='active'
  where a.organization_id=p_organization_id and a.status='active'
  limit 1;

  return pg_catalog.jsonb_build_object(
    'authorized',v_authorization_id is not null,
    'authorization_id',v_authorization_id,
    'it_manager_account_id',v_it_manager_account_id,
    'authorized_at',v_authorized_at
  );
end;
$$;

revoke all on function public.get_organization_it_access_administration_status(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.get_organization_it_access_administration_status(uuid)
  to authenticated;

comment on function public.get_organization_it_access_administration_status(uuid) is
  'Returns the current IT access-administration authorization status only to the active President/delegated Vice-President or the authorized IT Manager.';

commit;
