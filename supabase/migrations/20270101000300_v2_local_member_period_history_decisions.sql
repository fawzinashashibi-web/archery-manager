-- Expose the immutable collegial decision linked to each local membership period.
begin;

drop function public.list_organization_local_member_period_history(uuid);

create function public.list_organization_local_member_period_history(
  p_organization_id uuid
)
returns table (
  record_id uuid,
  first_name text,
  last_name text,
  joined_on date,
  ended_on date,
  period_status text,
  decision_date date,
  competent_body text,
  decision_reference text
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
    raise exception 'Only an authorized President or Secretary may consult local membership period history'
      using errcode = '42501';
  end if;

  return query
    select r.id, r.first_name, r.last_name, p.joined_on, p.ended_on, p.status,
      d.decided_on, d.competent_body, d.source_reference
    from public.organization_member_records r
    join public.organization_member_periods p on p.member_record_id = r.id
    left join lateral (
      select decision.decided_on, decision.competent_body, decision.source_reference
      from public.organization_member_record_events e
      join public.organization_local_member_decisions decision
        on decision.id::text = e.source_reference
      where e.period_id = p.id
        and e.member_record_id = r.id
        and e.source_kind = 'collegial_decision'
      limit 1
    ) d on true
    where r.organization_id = p_organization_id
      and r.linked_account_id is null
    order by p.joined_on desc, p.created_at desc;
end;
$$;

revoke all on function public.list_organization_local_member_period_history(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.list_organization_local_member_period_history(uuid)
  to authenticated;

comment on function public.list_organization_local_member_period_history(uuid) is
  'Returns every preserved local membership period and its linked immutable collegial admission or renewal decision to authorized membership administrators.';

commit;
