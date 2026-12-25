-- Archery Manager V2
-- A member's own resignation also closes that member's active governance
-- appointments and temporary delegations. No President approval is required.

begin;

create or replace function public.resign_from_organization(
  p_organization_id uuid,
  p_effective_on date default current_date
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_membership_id uuid;
  v_joined date;
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.user_accounts u
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'An active personal account is required'
      using errcode = '42501';
  end if;

  if p_effective_on is null or p_effective_on > current_date then
    raise exception 'Resignation date must not be in the future'
      using errcode = '22023';
  end if;

  select m.id, m.joined_on
    into v_membership_id, v_joined
  from public.organization_memberships m
  where m.organization_id = p_organization_id
    and m.account_id = v_actor
    and m.status = 'active'
  for update;

  if not found then
    raise exception 'No active membership exists for this account'
      using errcode = 'P0002';
  end if;

  if p_effective_on < v_joined then
    raise exception 'Resignation date cannot precede membership start'
      using errcode = '22023';
  end if;

  -- Keep the membership and governance histories chronologically coherent.
  if exists (
    select 1
    from public.organization_office_assignments a
    where a.organization_id = p_organization_id
      and a.account_id = v_actor
      and a.status = 'active'
      and a.assigned_on > p_effective_on
  ) or exists (
    select 1
    from public.organization_adjunct_delegations d
    left join public.organization_office_assignments titular
      on titular.id = d.titular_assignment_id
    where d.organization_id = p_organization_id
      and d.status = 'active'
      and d.assigned_on > p_effective_on
      and (
        d.adjunct_account_id = v_actor
        or (titular.account_id = v_actor and titular.status = 'active')
      )
  ) then
    raise exception 'Resignation date cannot precede an active governance appointment'
      using errcode = '22023';
  end if;

  -- End open adjunct activations for appointments held by the resigning
  -- member, either as the adjunct or as the titular Secretary/Treasurer.
  update public.organization_adjunct_activations a
  set ends_at = greatest(v_now, a.starts_at + interval '1 microsecond'),
      deactivated_by_account_id = v_actor,
      deactivation_reason = 'Membership resignation'
  where a.ends_at is null
    and exists (
      select 1
      from public.organization_adjunct_delegations d
      left join public.organization_office_assignments titular
        on titular.id = d.titular_assignment_id
      where d.id = a.delegation_id
        and d.organization_id = p_organization_id
        and d.status = 'active'
        and (
          d.adjunct_account_id = v_actor
          or (titular.account_id = v_actor and titular.status = 'active')
        )
    );

  -- End any active Vice-President delegation, or presidential delegation
  -- that depends on a President who is resigning.
  update public.organization_presidential_delegations d
  set ends_at = greatest(v_now, d.starts_at + interval '1 microsecond'),
      ended_by_account_id = v_actor,
      end_reason = 'Membership resignation'
  where d.organization_id = p_organization_id
    and d.ends_at is null
    and (
      exists (
        select 1
        from public.organization_office_assignments vp
        where vp.id = d.vice_president_assignment_id
          and vp.account_id = v_actor
          and vp.status = 'active'
      )
      or exists (
        select 1
        from public.organization_office_assignments president
        where president.organization_id = p_organization_id
          and president.account_id = v_actor
          and president.office_code = 'president'
          and president.status = 'active'
      )
    );

  -- End adjunct appointments before their titular statutory office.
  update public.organization_adjunct_delegations d
  set status = 'ended',
      ended_on = p_effective_on,
      ended_by_account_id = v_actor,
      end_reason = 'Membership resignation'
  where d.organization_id = p_organization_id
    and d.status = 'active'
    and (
      d.adjunct_account_id = v_actor
      or exists (
        select 1
        from public.organization_office_assignments titular
        where titular.id = d.titular_assignment_id
          and titular.account_id = v_actor
          and titular.status = 'active'
      )
    );

  -- Statutory office termination is part of the member's own resignation;
  -- it is not an approval or veto exercised by another officer.
  update public.organization_office_assignments a
  set status = 'ended',
      ended_on = p_effective_on,
      ended_by_account_id = v_actor,
      end_reason = 'Membership resignation'
  where a.organization_id = p_organization_id
    and a.account_id = v_actor
    and a.status = 'active';

  update public.organization_memberships
  set status = 'ended',
      ended_on = p_effective_on
  where id = v_membership_id;

  insert into public.organization_membership_events (
    membership_id, organization_id, account_id, event_type,
    effective_on, actor_account_id, source_kind
  ) values (
    v_membership_id, p_organization_id, v_actor, 'resignation_recorded',
    p_effective_on, v_actor, 'member_declaration'
  );

  perform app_private.write_audit_event(
    v_actor,
    'organization.membership_resigned',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'membership_id', v_membership_id,
      'effective_on', p_effective_on,
      'governance_appointments_ended', true
    ),
    null
  );
end;
$$;

revoke all on function public.resign_from_organization(uuid, date)
  from public, anon, authenticated, service_role;
grant execute on function public.resign_from_organization(uuid, date)
  to authenticated;

comment on function public.resign_from_organization(uuid, date) is
  'Self-service resignation based solely on the authenticated member declaration. It also ends that member''s statutory office assignments and adjunct/presidential delegations; no President approval is required.';

commit;
