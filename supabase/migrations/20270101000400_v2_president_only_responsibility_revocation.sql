-- Archery Manager V2
-- Revocation of application responsibilities remains an exclusive President power.
begin;

create or replace function public.can_revoke_organization_responsibilities(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id and m.organization_id = p_organization_id
     and m.status = 'active' and m.joined_on <= current_date
    join public.organization_office_assignments p
      on p.organization_id = m.organization_id and p.account_id = m.account_id
     and p.office_code = 'president' and p.status = 'active'
     and p.assigned_on <= current_date
    where u.id = auth.uid() and u.status = 'active'
  );
$$;

create or replace function public.end_organization_application_responsibility(
  p_organization_id uuid, p_assignment_id uuid, p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_assignment public.organization_office_assignments%rowtype;
  v_reason text := pg_catalog.btrim(p_reason);
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'A reason of 3 to 500 characters is required' using errcode = '22023';
  end if;
  perform 1 from public.organizations where id = p_organization_id for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;
  if not public.can_revoke_organization_responsibilities(p_organization_id) then
    raise exception 'Only the active President may revoke application responsibilities' using errcode = '42501';
  end if;
  select * into v_assignment
  from public.organization_office_assignments
  where id = p_assignment_id and organization_id = p_organization_id and status = 'active'
  for update;
  if not found then
    raise exception 'Active responsibility not found' using errcode = 'P0002';
  end if;
  if v_assignment.office_code = 'president' then
    raise exception 'The President cannot revoke their own President responsibility through this operation' using errcode = '42501';
  end if;
  update public.organization_office_assignments
  set status = 'ended', ended_on = current_date, ended_by_account_id = v_actor, end_reason = v_reason
  where id = p_assignment_id;
  perform app_private.write_audit_event(
    v_actor, 'organization.responsibility.revoked', 'organization', p_organization_id, 'success',
    pg_catalog.jsonb_build_object('assignment_id', p_assignment_id, 'account_id', v_assignment.account_id,
      'responsibility_code', v_assignment.office_code), null
  );
end;
$$;

revoke all on function public.can_revoke_organization_responsibilities(uuid) from public, anon, authenticated, service_role;
grant execute on function public.can_revoke_organization_responsibilities(uuid) to authenticated;
revoke all on function public.end_organization_application_responsibility(uuid, uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.end_organization_application_responsibility(uuid, uuid, text) to authenticated;

comment on function public.can_revoke_organization_responsibilities(uuid) is
  'True only for the active President; delegated Vice-President authority never includes revocation.';
comment on function public.end_organization_application_responsibility(uuid, uuid, text) is
  'President-only revocation of a non-President application responsibility, with mandatory reason and audit event.';

commit;
