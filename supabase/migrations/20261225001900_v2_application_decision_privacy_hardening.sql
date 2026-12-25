-- Harden the Secretary decision wrapper against application-id existence probing.
begin;
create or replace function public.record_organization_application_decision_and_admission(
  p_application_id uuid,p_decision_outcome text,p_decided_on date,
  p_competent_body text,p_source_reference text default null,
  p_membership_effective_on date default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_app public.organization_membership_applications%rowtype;
  v_decision_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;

  select a.* into v_app
  from public.organization_membership_applications a
  where a.id=p_application_id and a.status='submitted'
    and exists(
      select 1 from public.organization_memberships m
      join public.organization_office_assignments o
        on o.organization_id=m.organization_id and o.account_id=m.account_id
        and o.office_code='secretary' and o.status='active'
      join public.organizations org on org.id=m.organization_id
      where m.organization_id=a.organization_id and m.account_id=v_actor
        and m.status='active' and org.verification_status='verified'
    )
  for update;

  if not found then
    -- Do not reveal whether an application id exists outside the caller's perimeter.
    raise exception 'Application unavailable or caller is not authorized to administer it'
      using errcode='42501';
  end if;

  if p_decision_outcome='approved' then
    if p_membership_effective_on is null or p_membership_effective_on>current_date
      or p_decided_on is null or p_membership_effective_on<p_decided_on then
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
comment on function public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date) is
  'Secretary-only atomic transcription of a prior collegial decision and resulting admission. Unauthorized callers cannot probe application identifiers.';
commit;
