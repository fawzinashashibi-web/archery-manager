-- Membership administration follows the effective Secretary authority,
-- including an activated Secretary Adjunct, and is disabled with space access.
begin;

create or replace function public.can_manage_organization_membership_applications(
  p_organization_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and app_private.has_secretary_membership_admin_authority(p_organization_id, auth.uid());
$$;

create or replace function public.get_organization_membership_application_queue(
  p_organization_id uuid
)
returns table(application_id uuid,applicant_account_id uuid,applicant_email text,submitted_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;
  if not app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor) then
    raise exception 'Only the active Secretary or activated Secretary Adjunct with current Organization access may view this queue'
      using errcode = '42501';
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
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid(); v_app public.organization_membership_applications%rowtype; v_decision uuid;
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
    raise exception 'Only the active Secretary or activated Secretary Adjunct with current Organization access may record a prior collegial decision'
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
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid(); v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_effective_on is null or p_effective_on>current_date then
    raise exception 'Membership effective date must not be in the future' using errcode='22023';
  end if;
  if not app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor) then
    raise exception 'Only the active Secretary or activated Secretary Adjunct with current Organization access may administer membership'
      using errcode='42501';
  end if;
  if not exists(select 1 from public.organization_membership_decisions d
    where d.id=p_decision_id and d.organization_id=p_organization_id and d.account_id=p_account_id
      and d.decision_kind='initial_admission' and d.decision_outcome='approved' and d.decided_on<=p_effective_on) then
    raise exception 'A prior approved collegial admission decision is required' using errcode='42501';
  end if;
  if not exists(select 1 from public.user_accounts u where u.id=p_account_id and u.status='active') then
    raise exception 'The applicant must have an active personal account' using errcode='22023';
  end if;
  insert into public.organization_memberships(organization_id,account_id,status,joined_on,created_by_account_id)
    values(p_organization_id,p_account_id,'active',p_effective_on,v_actor) returning id into v_id;
  insert into public.organization_membership_events(
    membership_id,organization_id,account_id,event_type,effective_on,actor_account_id,source_kind,source_reference
  ) values(v_id,p_organization_id,p_account_id,'membership_recorded',p_effective_on,v_actor,'collegial_decision',p_decision_id::text);
  perform app_private.write_audit_event(v_actor,'organization.membership_recorded','organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('membership_id',v_id,'subject_account_id',p_account_id,'decision_id',p_decision_id),null);
  return v_id;
end;
$$;

create or replace function public.record_organization_application_decision_and_admission(
  p_application_id uuid,p_decision_outcome text,p_decided_on date,
  p_competent_body text,p_source_reference text default null,p_membership_effective_on date default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid(); v_app public.organization_membership_applications%rowtype; v_decision_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select a.* into v_app from public.organization_membership_applications a
    where a.id=p_application_id and a.status='submitted' for update;
  if not found then raise exception 'Application is not awaiting a decision' using errcode='P0002'; end if;
  if not app_private.has_secretary_membership_admin_authority(v_app.organization_id,v_actor) then
    raise exception 'Only the active Secretary or activated Secretary Adjunct with current Organization access may record a decision'
      using errcode='42501';
  end if;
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
  v_decision_id:=public.record_organization_application_decision(
    p_application_id,p_decision_outcome,p_decided_on,p_competent_body,p_source_reference);
  if p_decision_outcome='approved' then
    perform public.record_organization_membership(v_app.organization_id,v_app.account_id,p_membership_effective_on,v_decision_id);
  end if;
  return v_decision_id;
end;
$$;

revoke all on function public.can_manage_organization_membership_applications(uuid) from public,anon,authenticated,service_role;
grant execute on function public.can_manage_organization_membership_applications(uuid) to authenticated;
revoke all on function public.get_organization_membership_application_queue(uuid) from public,anon,authenticated,service_role;
revoke all on function public.record_organization_application_decision(uuid,text,date,text,text) from public,anon,authenticated,service_role;
revoke all on function public.record_organization_membership(uuid,uuid,date,uuid) from public,anon,authenticated,service_role;
revoke all on function public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date)
  from public,anon,authenticated,service_role;
grant execute on function public.get_organization_membership_application_queue(uuid) to authenticated;
grant execute on function public.record_organization_application_decision(uuid,text,date,text,text) to authenticated;
grant execute on function public.record_organization_membership(uuid,uuid,date,uuid) to authenticated;
grant execute on function public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date) to authenticated;

comment on function public.can_manage_organization_membership_applications(uuid) is
  'True only for the active Secretary or an activated Secretary Adjunct with current active Organization space access.';
comment on function public.record_organization_application_decision_and_admission(uuid,text,date,text,text,date) is
  'Transcribes an already-made collegial decision; it does not grant decision authority to the Secretary or Secretary Adjunct.';

commit;
