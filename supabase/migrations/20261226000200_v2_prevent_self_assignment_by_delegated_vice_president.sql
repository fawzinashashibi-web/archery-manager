-- Archery Manager V2
-- Prevent a delegated Vice-President from granting themselves additional roles.
begin;

create or replace function public.assign_organization_application_responsibility(
  p_organization_id uuid,
  p_account_id uuid,
  p_responsibility_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_assignment_id uuid;
  v_existing_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_responsibility_code is null or p_responsibility_code not in ('secretary', 'treasurer', 'it_manager', 'vice_president') then
    raise exception 'Only Secretary, Treasurer, IT manager or Vice-President can be nominated here'
      using errcode = '22023';
  end if;
  if p_account_id is null then
    raise exception 'A member account is required' using errcode = '22023';
  end if;

  perform 1 from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  if not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the active President or currently delegated Vice-President may nominate application responsibilities'
      using errcode = '42501';
  end if;

  if p_account_id = v_actor and not (
    p_responsibility_code = 'secretary'
    and exists (
      select 1
      from public.organization_office_assignments president
      where president.organization_id = p_organization_id
        and president.account_id = v_actor
        and president.office_code = 'president'
        and president.status = 'active'
        and president.assigned_on <= current_date
    )
  ) then
    raise exception 'A delegated Vice-President cannot grant themselves an application responsibility; the President may hold the Secretary responsibility in addition to the presidency'
      using errcode = '42501';
  end if;

  if p_responsibility_code = 'vice_president' and not exists (
    select 1
    from public.organization_office_assignments p
    where p.organization_id = p_organization_id
      and p.account_id = v_actor
      and p.office_code = 'president'
      and p.status = 'active'
      and p.assigned_on <= current_date
  ) then
    raise exception 'A delegated Vice-President cannot appoint or replace the Vice-President designation'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    where u.id = p_account_id and u.status = 'active'
  ) then
    raise exception 'The nominated person must have an active personal account and active organization membership'
      using errcode = '23514';
  end if;

  select a.id into v_existing_id
  from public.organization_office_assignments a
  where a.organization_id = p_organization_id
    and a.office_code = p_responsibility_code
    and a.status = 'active'
  for update;

  if v_existing_id is not null then
    if exists (
      select 1 from public.organization_office_assignments a
      where a.id = v_existing_id and a.account_id = p_account_id
    ) then
      return v_existing_id;
    end if;

    update public.organization_office_assignments
    set status = 'ended',
        ended_on = current_date,
        ended_by_account_id = v_actor,
        end_reason = 'Responsabilité réattribuée par le Président ou le Vice-président délégué'
    where id = v_existing_id;
  end if;

  insert into public.organization_office_assignments (
    organization_id, account_id, office_code, assigned_on, assigned_by_account_id
  ) values (
    p_organization_id, p_account_id, p_responsibility_code, current_date, v_actor
  )
  returning id into v_assignment_id;

  perform app_private.write_audit_event(
    v_actor,
    'organization.responsibility.assigned',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'assignment_id', v_assignment_id,
      'account_id', p_account_id,
      'responsibility_code', p_responsibility_code
    ),
    null
  );

  return v_assignment_id;
end;
$$;

revoke all on function public.assign_organization_application_responsibility(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.assign_organization_application_responsibility(uuid, uuid, text)
  to authenticated;

comment on function public.assign_organization_application_responsibility(uuid, uuid, text) is
  'President-controlled nomination of an active organization member; a delegated Vice-President may nominate others during an active delegation but may never grant a responsibility to themselves.';

commit;
