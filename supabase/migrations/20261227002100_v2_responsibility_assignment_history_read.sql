-- Archery Manager V2
-- Preserve Secretary read-only access while exposing immutable responsibility history.
begin;

create or replace function public.get_organization_responsibility_management(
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
  v_result jsonb;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not (
    app_private.organization_actor_has_presidential_authority(p_organization_id)
    or app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor)
  ) then
    raise exception 'Only the active President, delegated Vice-President or active Secretary may consult application responsibilities'
      using errcode = '42501';
  end if;

  select pg_catalog.jsonb_build_object(
    'organization_id', o.id,
    'display_name', o.display_name,
    'verification_status', o.verification_status,
    'assignments', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'assignment_id', a.id,
          'account_id', a.account_id,
          'email', au.email,
          'office_code', a.office_code,
          'assigned_on', a.assigned_on,
          'status', a.status,
          'ended_on', a.ended_on,
          'end_reason', a.end_reason
        ) order by a.status, a.assigned_on desc, a.office_code
      )
      from public.organization_office_assignments a
      join auth.users au on au.id = a.account_id
      where a.organization_id = o.id
        and (a.status = 'active' or app_private.organization_actor_has_presidential_authority(p_organization_id))
    ), '[]'::jsonb),
    'eligible_members', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'account_id', m.account_id,
          'email', au.email
        ) order by au.email
      )
      from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      join auth.users au on au.id = m.account_id
      where m.organization_id = o.id
        and m.status = 'active'
        and m.joined_on <= current_date
    ), '[]'::jsonb)
  )
  into v_result
  from public.organizations o
  where o.id = p_organization_id;

  if v_result is null then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  return v_result;
end;
$$;

revoke all on function public.get_organization_responsibility_management(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_organization_responsibility_management(uuid)
  to authenticated;

comment on function public.get_organization_responsibility_management(uuid) is
  'Active President, delegated Vice-President or active Secretary/activated Secretary Adjunct may consult active application responsibility assignments; presidential authority additionally sees the full immutable history and may change assignments.';

commit;
