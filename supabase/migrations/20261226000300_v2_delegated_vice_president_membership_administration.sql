-- Archery Manager V2
-- Extend membership administration to the actively delegated Vice-President.
-- The President's membership and application authority remain protected.
begin;

create or replace function public.get_organization_membership_admin_list(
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

  if not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the active President or currently delegated Vice-President may administer organization membership'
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

create or replace function public.end_organization_membership_by_president(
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

  if not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the active President or currently delegated Vice-President may end another member membership'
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
    raise exception 'The acting President or delegated Vice-President must use the personal resignation process to end their own membership'
      using errcode = '42501';
  end if;
  if exists (
    select 1
    from public.organization_office_assignments president
    where president.organization_id = p_organization_id
      and president.account_id = v_membership.account_id
      and president.office_code = 'president'
      and president.status = 'active'
      and president.assigned_on <= current_date
  ) then
    raise exception 'The President membership cannot be ended through delegated or administrative membership termination'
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
      deactivation_reason = 'Membership ended under presidential authority'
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
      end_reason = 'Membership ended under presidential authority'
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
      end_reason = 'Membership ended under presidential authority'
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
      end_reason = 'Membership ended under presidential authority'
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
    pg_catalog.jsonb_build_object('reason', v_reason, 'ended_by_president', exists (select 1 from public.organization_office_assignments p where p.organization_id = p_organization_id and p.account_id = v_actor and p.office_code = 'president' and p.status = 'active' and p.assigned_on <= current_date),
      'ended_by_delegated_vice_president', not exists (select 1 from public.organization_office_assignments p where p.organization_id = p_organization_id and p.account_id = v_actor and p.office_code = 'president' and p.status = 'active' and p.assigned_on <= current_date))
  );

  perform app_private.write_audit_event(
    v_actor,
    'organization.membership_ended_by_presidential_authority',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'membership_id', v_membership.id,
      'subject_account_id', v_membership.account_id,
      'effective_on', p_effective_on,
      'governance_appointments_ended', true,
      'actor_authority', case when exists (select 1 from public.organization_office_assignments p where p.organization_id = p_organization_id and p.account_id = v_actor and p.office_code = 'president' and p.status = 'active' and p.assigned_on <= current_date) then 'president' else 'delegated_vice_president' end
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
  'Active President or currently delegated Vice-President may list active organization members for administrative membership management.';
comment on function public.end_organization_membership_by_president(uuid, uuid, text, date, text) is
  'Active President or currently delegated Vice-President may end another member membership. The President membership is never endable through this operation. Associated application responsibilities and temporary delegations are closed atomically.';

commit;
