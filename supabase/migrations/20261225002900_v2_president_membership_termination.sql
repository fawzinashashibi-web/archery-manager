-- President-only administrative termination of another member's membership.
-- The member's own resignation remains a separate self-service operation.

begin;

create function public.get_organization_membership_admin_list(
  p_organization_id uuid
)
returns table (
  membership_id uuid,
  account_id uuid,
  member_email text,
  joined_on date,
  is_current_account boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.organization_office_assignments a
      on a.organization_id = m.organization_id
     and a.account_id = m.account_id
     and a.office_code = 'president'
     and a.status = 'active'
     and a.assigned_on <= current_date
    where u.id = v_actor
      and u.status = 'active'
  ) then
    raise exception 'Only the active President may administer organization membership'
      using errcode = '42501';
  end if;

  return query
    select m.id, m.account_id, au.email::text, m.joined_on,
      m.account_id = v_actor
    from public.organization_memberships m
    join public.user_accounts u on u.id = m.account_id and u.status = 'active'
    join auth.users au on au.id = m.account_id
    where m.organization_id = p_organization_id
      and m.status = 'active'
      and m.joined_on <= current_date
    order by m.joined_on, au.email;
end;
$$;

create function public.end_organization_membership_by_president(
  p_organization_id uuid,
  p_membership_id uuid,
  p_reason text,
  p_effective_on date default current_date,
  p_source_reference text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_membership public.organization_memberships%rowtype;
  v_reason text := pg_catalog.btrim(p_reason);
  v_now timestamptz := pg_catalog.clock_timestamp();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 500
     or (p_source_reference is not null and pg_catalog.char_length(p_source_reference) > 500) then
    raise exception 'A reason of 3 to 500 characters and a valid source reference are required'
      using errcode = '22023';
  end if;
  if p_effective_on is null or p_effective_on > current_date then
    raise exception 'Membership end date must not be in the future'
      using errcode = '22023';
  end if;

  perform 1 from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.organization_office_assignments a
      on a.organization_id = m.organization_id
     and a.account_id = m.account_id
     and a.office_code = 'president'
     and a.status = 'active'
     and a.assigned_on <= current_date
    where u.id = v_actor
      and u.status = 'active'
  ) then
    raise exception 'Only the active President may end another member membership'
      using errcode = '42501';
  end if;

  select * into v_membership
  from public.organization_memberships
  where id = p_membership_id
    and organization_id = p_organization_id
    and status = 'active'
  for update;

  if not found then
    raise exception 'Active membership not found' using errcode = 'P0002';
  end if;
  if v_membership.account_id = v_actor then
    raise exception 'The President must use the personal resignation process to end their own membership'
      using errcode = '42501';
  end if;
  if p_effective_on < v_membership.joined_on then
    raise exception 'Membership end date cannot precede the membership start'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.organization_office_assignments a
    where a.organization_id = p_organization_id
      and a.account_id = v_membership.account_id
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
        d.adjunct_account_id = v_membership.account_id
        or (titular.account_id = v_membership.account_id and titular.status = 'active')
      )
  ) then
    raise exception 'Membership end date cannot precede an active governance appointment'
      using errcode = '22023';
  end if;

  -- Close active temporary powers first, whether the member is the adjunct,
  -- titular Secretary/Treasurer, or the Vice-President.
  update public.organization_adjunct_activations activation
  set ends_at = greatest(v_now, activation.starts_at + interval '1 microsecond'),
      deactivated_by_account_id = v_actor,
      deactivation_reason = 'Membership ended by the President'
  where activation.ends_at is null
    and exists (
      select 1
      from public.organization_adjunct_delegations d
      left join public.organization_office_assignments titular
        on titular.id = d.titular_assignment_id
      where d.id = activation.delegation_id
        and d.organization_id = p_organization_id
        and d.status = 'active'
        and (
          d.adjunct_account_id = v_membership.account_id
          or (titular.account_id = v_membership.account_id and titular.status = 'active')
        )
    );

  update public.organization_presidential_delegations d
  set ends_at = greatest(v_now, d.starts_at + interval '1 microsecond'),
      ended_by_account_id = v_actor,
      end_reason = 'Membership ended by the President'
  where d.organization_id = p_organization_id
    and d.ends_at is null
    and exists (
      select 1
      from public.organization_office_assignments vp
      where vp.id = d.vice_president_assignment_id
        and vp.account_id = v_membership.account_id
        and vp.status = 'active'
    );

  update public.organization_adjunct_delegations d
  set status = 'ended',
      ended_on = p_effective_on,
      ended_by_account_id = v_actor,
      end_reason = 'Membership ended by the President'
  where d.organization_id = p_organization_id
    and d.status = 'active'
    and (
      d.adjunct_account_id = v_membership.account_id
      or exists (
        select 1
        from public.organization_office_assignments titular
        where titular.id = d.titular_assignment_id
          and titular.account_id = v_membership.account_id
          and titular.status = 'active'
      )
    );

  update public.organization_office_assignments a
  set status = 'ended',
      ended_on = p_effective_on,
      ended_by_account_id = v_actor,
      end_reason = 'Membership ended by the President'
  where a.organization_id = p_organization_id
    and a.account_id = v_membership.account_id
    and a.status = 'active';

  update public.organization_memberships
  set status = 'ended',
      ended_on = p_effective_on
  where id = v_membership.id;

  insert into public.organization_membership_events (
    membership_id, organization_id, account_id, event_type,
    effective_on, actor_account_id, source_kind, source_reference, metadata
  ) values (
    v_membership.id, p_organization_id, v_membership.account_id,
    'membership_ended', p_effective_on, v_actor, 'administrative_record',
    p_source_reference,
    pg_catalog.jsonb_build_object('reason', v_reason, 'ended_by_president', true)
  );

  perform app_private.write_audit_event(
    v_actor,
    'organization.membership_ended_by_president',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'membership_id', v_membership.id,
      'subject_account_id', v_membership.account_id,
      'effective_on', p_effective_on,
      'governance_appointments_ended', true
    ),
    null
  );
end;
$$;

revoke all on function public.get_organization_membership_admin_list(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.end_organization_membership_by_president(uuid, uuid, text, date, text)
  from public, anon, authenticated, service_role;
grant execute on function public.get_organization_membership_admin_list(uuid)
  to authenticated;
grant execute on function public.end_organization_membership_by_president(uuid, uuid, text, date, text)
  to authenticated;

comment on function public.get_organization_membership_admin_list(uuid) is
  'President-only list of active members for administrative membership management.';
comment on function public.end_organization_membership_by_president(uuid, uuid, text, date, text) is
  'President-only termination of another member membership. It closes the member application responsibilities and temporary delegations in one transaction. The member own resignation remains separate.';

commit;
