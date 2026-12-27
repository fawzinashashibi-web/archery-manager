-- Lot 0/1 bridge: temporary Secretary-Adjunct authority for operational
-- membership administration only. No collegial decision authority is created.
begin;

create or replace function app_private.has_secretary_membership_admin_authority(
  p_organization_id uuid, p_actor uuid
) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_memberships m
    join public.organization_office_assignments secretary
      on secretary.organization_id=m.organization_id
     and secretary.office_code='secretary'
     and secretary.status='active'
    join public.organization_adjunct_delegations d
      on d.organization_id=m.organization_id
     and d.titular_assignment_id=secretary.id
     and d.adjunct_account_id=m.account_id
     and d.status='active'
    join public.organization_adjunct_activations activation
      on activation.delegation_id=d.id
     and activation.starts_at <= pg_catalog.clock_timestamp()
     and (activation.ends_at is null or activation.ends_at > pg_catalog.clock_timestamp())
    join public.organizations org
      on org.id=m.organization_id and org.verification_status='verified'
    join public.user_accounts actor
      on actor.id=m.account_id and actor.status='active'
    where m.organization_id=p_organization_id
      and m.account_id=p_actor and m.status='active'
  )
  or exists (
    select 1
    from public.organization_memberships m
    join public.organization_office_assignments secretary
      on secretary.organization_id=m.organization_id
     and secretary.account_id=m.account_id
     and secretary.office_code='secretary' and secretary.status='active'
    join public.organizations org
      on org.id=m.organization_id and org.verification_status='verified'
    join public.user_accounts actor
      on actor.id=m.account_id and actor.status='active'
    where m.organization_id=p_organization_id
      and m.account_id=p_actor and m.status='active'
  );
$$;
revoke all on function app_private.has_secretary_membership_admin_authority(uuid,uuid)
  from public, anon, authenticated, service_role;

create or replace function public.get_organization_membership_application_queue(p_organization_id uuid)
returns table(application_id uuid,applicant_account_id uuid,applicant_email text,submitted_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if not app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor) then
    raise exception 'Only the active Secretary or temporarily activated Secretary Adjunct may view this application queue'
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

create or replace function public.record_organization_application_decision(
  p_application_id uuid,p_decision_outcome text,p_decided_on date,
  p_competent_body text,p_source_reference text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_app public.organization_membership_applications%rowtype; v_decision uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_decision_outcome not in ('approved','refused') or p_decided_on is null or p_decided_on>current_date
    or p_competent_body is null or pg_catalog.char_length(pg_catalog.btrim(p_competent_body)) not between 2 and 160
    or (p_source_reference is not null and pg_catalog.char_length(p_source_reference)>500) then
    raise exception 'Invalid collegial decision details' using errcode='22023';
  end if;
  select a.* into v_app from public.organization_membership_applications a
    where a.id=p_application_id and a.status='submitted' for update;
  if not found then raise exception 'Application is not awaiting a decision' using errcode='P0002'; end if;
  if not app_private.has_secretary_membership_admin_authority(v_app.organization_id,v_actor) then
    raise exception 'Only the active Secretary or temporarily activated Secretary Adjunct may record the prior competent-body decision'
      using errcode='42501';
  end if;
  insert into public.organization_membership_decisions(
    organization_id,account_id,decision_kind,decision_outcome,decided_on,competent_body,
    recorded_by_account_id,source_reference,application_id
  ) values(v_app.organization_id,v_app.account_id,'initial_admission',p_decision_outcome,
    p_decided_on,pg_catalog.btrim(p_competent_body),v_actor,p_source_reference,p_application_id)
  returning id into v_decision;
  update public.organization_membership_applications
    set status=p_decision_outcome,decided_at=pg_catalog.clock_timestamp()
    where id=p_application_id;
  perform app_private.write_audit_event(v_actor,'organization.membership_application_decided',
    'organization',v_app.organization_id,'success',
    pg_catalog.jsonb_build_object('application_id',p_application_id,'decision_id',v_decision,
      'subject_account_id',v_app.account_id,'outcome',p_decision_outcome),null);
  return v_decision;
end;
$$;

create or replace function public.record_organization_membership(
  p_organization_id uuid,p_account_id uuid,p_effective_on date,p_decision_id uuid
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_effective_on is null or p_effective_on>current_date then
    raise exception 'Membership effective date must not be in the future' using errcode='22023';
  end if;
  if not app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor) then
    raise exception 'Only the active Secretary or temporarily activated Secretary Adjunct may administer membership'
      using errcode='42501';
  end if;
  if not exists (
    select 1 from public.organization_membership_decisions d
    where d.id=p_decision_id and d.organization_id=p_organization_id
      and d.account_id=p_account_id and d.decision_kind='initial_admission'
      and d.decision_outcome='approved' and d.decided_on<=p_effective_on
  ) then raise exception 'A prior approved collegial admission decision is required' using errcode='42501'; end if;
  if not exists (select 1 from public.user_accounts u where u.id=p_account_id and u.status='active') then
    raise exception 'The applicant must have an active personal account' using errcode='22023';
  end if;
  insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
  values(p_organization_id,p_account_id,'active',p_effective_on,v_actor) returning id into v_id;
  insert into public.organization_membership_events(
    membership_id,organization_id,account_id,event_type,effective_on,actor_account_id,source_kind,source_reference
  ) values(v_id,p_organization_id,p_account_id,'membership_recorded',p_effective_on,v_actor,
    'collegial_decision',p_decision_id::text);
  perform app_private.write_audit_event(v_actor,'organization.membership_recorded',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('membership_id',v_id,'subject_account_id',p_account_id,
      'decision_id',p_decision_id),null);
  return v_id;
end;
$$;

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
    and app_private.has_secretary_membership_admin_authority(a.organization_id,v_actor)
  for update;
  if not found then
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

comment on function app_private.has_secretary_membership_admin_authority(uuid,uuid) is
  'Internal authorization for the active Secretary or an active Secretary Adjunct with an explicit current activation; grants operational membership administration only.';
commit;