-- Secretary-side application queue and atomic transcription/admission.
-- The Secretary records an existing collegial decision; this RPC does not create one.
begin;
create function public.get_organization_membership_application_queue(p_organization_id uuid)
returns table(application_id uuid,applicant_account_id uuid,applicant_email text,submitted_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if not exists(
    select 1 from public.organization_memberships m
    join public.organization_office_assignments a on a.organization_id=m.organization_id
      and a.account_id=m.account_id and a.office_code='secretary' and a.status='active'
    join public.organizations o on o.id=m.organization_id
    where m.organization_id=p_organization_id and m.account_id=v_actor
      and m.status='active' and o.verification_status='verified'
  ) then
    raise exception 'Only the active Secretary of a verified organization may view its application queue'
      using errcode='42501';
  end if;
  return query
    select a.id,a.account_id,u.email::text,a.submitted_at
    from public.organization_membership_applications a
    join auth.users u on u.id=a.account_id
    where a.organization_id=p_organization_id and a.status='submitted'
    order by a.submitted_at,a.id;
end;
$$;

create function public.record_organization_application_decision_and_admission(
  p_application_id uuid,p_decision_outcome text,p_decided_on date,
  p_competent_body text,p_source_reference text default null,
  p_membership_effective_on date default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_app public.organization_membership_applications%rowtype; v_decision_id uuid;
begin
  select a.* into v_app from public.organization_membership_applications a
  where a.id=p_application_id and a.status='submitted' for update;
  if not found then raise exception 'Application is not awaiting a decision' using errcode='P0002'; end if;
  if p_decision_outcome='approved' then
    if p_membership_effective_on is null or p_membership_effective_on>current_date
      or p_membership_effective_on<p_decided_on then
      raise exception 'An approved admission requires a valid membership effective date on or after the decision'
        using errcode='22023';
    end if;
  elsif p_decision_outcome='refused' then
    if p_membership_effective_on is not null then
      raise exception 'A refused application cannot have a membership effective date' using errcode='22023';
    end if;
  else
    raise exception 'Invalid decision outcome' using errcode='22023';
  end if;
  v_decision_id := public.record_organization_application_decision(
    p_application_id,p_decision_outcome,p_decided_on,p_competent_body,p_source_reference
  );
  if p_decision_outcome='approved' then
    perform public.record_organization_membership(
      v_app.organization_id,v_app.account_id,p_membership_effective_on,v_decision_id
    );
  end if;
  return v_decision_id;
end;
$$;

revoke all on function public.get_organization_membership_application_queue(uuid) from public,anon,authenticated,service_role;
revoke all on function public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)
  from public,anon,authenticated,service_role;
grant execute on function public.get_organization_membership_application_queue(uuid) to authenticated;
grant execute on function public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)
  to authenticated;
comment on function public.get_organization_membership_application_queue(uuid) is
  'Secretary-only pending application queue. Exposes applicant email only to the active Secretary of the verified organization.';
comment on function public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date) is
  'Atomically transcribes a prior collegial decision and, only when approved, records the resulting membership. The Secretary has no decision authority.';
commit;
