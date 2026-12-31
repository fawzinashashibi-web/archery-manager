-- Local member period closure and renewal/rejoining on the same stable record.
begin;

create or replace function public.list_organization_local_member_record_history(
  p_organization_id uuid
)
returns table (
  record_id uuid,
  first_name text,
  last_name text,
  email text,
  phone text,
  last_joined_on date,
  last_ended_on date
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id, v_actor)
    or not (
      app_private.organization_actor_has_presidential_authority(p_organization_id)
      or app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor)
    ) then
    raise exception 'Only an authorized President or Secretary may consult local member history'
      using errcode = '42501';
  end if;

  return query
    select r.id, r.first_name, r.last_name, r.email, r.phone, p.joined_on, p.ended_on
    from public.organization_member_records r
    join lateral (
      select mp.joined_on, mp.ended_on, mp.status
      from public.organization_member_periods mp
      where mp.member_record_id = r.id
      order by mp.joined_on desc, mp.created_at desc
      limit 1
    ) p on true
    where r.organization_id = p_organization_id
      and r.linked_account_id is null
      and p.status = 'ended'
    order by p.ended_on desc, pg_catalog.lower(r.last_name), pg_catalog.lower(r.first_name);
end;
$$;

create or replace function public.list_organization_local_member_period_history(
  p_organization_id uuid
)
returns table (
  record_id uuid,
  first_name text,
  last_name text,
  joined_on date,
  ended_on date,
  period_status text
)
language plpgsql
stable
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id, v_actor)
    or not (
      app_private.organization_actor_has_presidential_authority(p_organization_id)
      or app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor)
    ) then
    raise exception 'Only an authorized President or Secretary may consult local membership period history'
      using errcode = '42501';
  end if;

  return query
    select r.id, r.first_name, r.last_name, p.joined_on, p.ended_on, p.status
    from public.organization_member_records r
    join public.organization_member_periods p on p.member_record_id = r.id
    where r.organization_id = p_organization_id
      and r.linked_account_id is null
    order by p.joined_on desc, p.created_at desc;
end;
$;

create or replace function public.transition_organization_local_member_period(
  p_organization_id uuid,
  p_record_id uuid,
  p_action text,
  p_effective_on date
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_period public.organization_member_periods%rowtype;
  v_new_period_id uuid;
  v_event_type text;
begin
  if v_actor is null or not exists (
    select 1 from public.user_accounts u
    where u.id = v_actor and u.status = 'active'
  ) then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id, v_actor)
    or not (
      app_private.organization_actor_has_presidential_authority(p_organization_id)
      or app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor)
    ) then
    raise exception 'Only an authorized President or Secretary may manage local membership periods'
      using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('end', 'renew') or p_effective_on is null then
    raise exception 'A valid period action and effective date are required' using errcode = '22023';
  end if;

  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;
  perform 1 from public.organization_member_records r
    where r.id = p_record_id and r.organization_id = p_organization_id
      and r.linked_account_id is null
    for update;
  if not found then
    raise exception 'Local member record not found' using errcode = 'P0002';
  end if;

  select mp.* into v_period
  from public.organization_member_periods mp
  where mp.member_record_id = p_record_id
  order by mp.joined_on desc, mp.created_at desc
  limit 1
  for update;

  if not found then
    raise exception 'Membership period not found' using errcode = 'P0002';
  end if;

  if p_action = 'end' then
    if v_period.status <> 'active' or v_period.ended_on is not null then
      raise exception 'There is no open membership period to end' using errcode = '55000';
    end if;
    if p_effective_on < v_period.joined_on or p_effective_on > current_date then
      raise exception 'The end date must be between the period start date and today' using errcode = '22023';
    end if;
    update public.organization_member_periods
      set status = 'ended', ended_on = p_effective_on
      where id = v_period.id;
    v_new_period_id := v_period.id;
    v_event_type := 'membership_ended';
  else
    if v_period.status <> 'ended' or v_period.ended_on is null then
      raise exception 'End the current membership period before recording a renewal or rejoining' using errcode = '55000';
    end if;
    if p_effective_on <= v_period.ended_on then
      raise exception 'A new membership period must start after the previous period ends' using errcode = '22023';
    end if;
    insert into public.organization_member_periods (
      member_record_id, joined_on, status
    ) values (
      p_record_id, p_effective_on, 'active'
    ) returning id into v_new_period_id;
    v_event_type := 'membership_renewed';
  end if;

  insert into public.organization_member_record_events (
    member_record_id, period_id, event_type, effective_on,
    actor_account_id, source_kind, metadata
  ) values (
    p_record_id, v_new_period_id, v_event_type, p_effective_on,
    v_actor, 'administrative_record',
    pg_catalog.jsonb_build_object('period_action', p_action)
  );

  perform app_private.write_audit_event(
    v_actor,
    case when p_action = 'end'
      then 'organization.local_member_period_ended'
      else 'organization.local_member_period_started' end,
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'member_record_id', p_record_id,
      'period_id', v_new_period_id,
      'effective_on', p_effective_on
    ),
    null
  );
  return v_new_period_id;
end;
$$;

revoke all on function public.list_organization_local_member_record_history(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.list_organization_local_member_period_history(uuid)\n  from public, anon, authenticated, service_role;\nrevoke all on function public.transition_organization_local_member_period(uuid,uuid,text,date)
  from public, anon, authenticated, service_role;
grant execute on function public.list_organization_local_member_record_history(uuid)
  to authenticated;
grant execute on function public.list_organization_local_member_period_history(uuid)\n  to authenticated;\ngrant execute on function public.transition_organization_local_member_period(uuid,uuid,text,date)
  to authenticated;

comment on function public.list_organization_local_member_record_history(uuid) is
  'Lists former local members by their latest ended period, without exposing personal Archer accounts.';
comment on function public.list_organization_local_member_period_history(uuid) is\n  'Returns every preserved local membership period to authorized membership administrators.';\ncomment on function public.transition_organization_local_member_period(uuid,uuid,text,date) is
  'Ends an open local membership period or starts a later period on the same stable local member record. Gaps are preserved and periods cannot overlap.';

commit;
