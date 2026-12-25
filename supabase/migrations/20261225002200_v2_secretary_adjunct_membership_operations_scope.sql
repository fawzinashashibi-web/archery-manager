-- Extend the temporary Secretary-Adjunct scope to the Secretary's
-- ordinary membership administration and close application-id probing.
begin;

create or replace function public.record_organization_application_decision(
  p_application_id uuid,p_decision_outcome text,p_decided_on date,
  p_competent_body text,p_source_reference text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_app public.organization_membership_applications%rowtype;
  v_decision uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_decision_outcome not in ('approved','refused') or p_decided_on is null
    or p_decided_on>current_date or p_competent_body is null
    or pg_catalog.char_length(pg_catalog.btrim(p_competent_body)) not between 2 and 160
    or (p_source_reference is not null and pg_catalog.char_length(p_source_reference)>500) then
    raise exception 'Invalid collegial decision details' using errcode='22023';
  end if;

  -- Authorization is part of the row predicate: callers cannot distinguish
  -- a nonexistent application from one outside their authority perimeter.
  select a.* into v_app
  from public.organization_membership_applications a
  where a.id=p_application_id and a.status='submitted'
    and app_private.has_secretary_membership_admin_authority(a.organization_id,v_actor)
  for update;
  if not found then
    raise exception 'Application unavailable or caller is not authorized to administer it'
      using errcode='42501';
  end if;

  insert into public.organization_membership_decisions(
    organization_id,account_id,decision_kind,decision_outcome,decided_on,
    competent_body,recorded_by_account_id,source_reference,application_id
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

create or replace function public.record_organization_membership_decision(
  p_organization_id uuid,p_account_id uuid,p_decision_kind text,
  p_decision_outcome text,p_decided_on date,p_competent_body text,
  p_source_reference text default null
) returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_decision_kind not in ('initial_admission','renewal')
    or p_decision_outcome not in ('approved','refused') or p_decided_on is null
    or p_decided_on>current_date or p_competent_body is null
    or pg_catalog.char_length(pg_catalog.btrim(p_competent_body)) not between 2 and 160
    or (p_source_reference is not null and pg_catalog.char_length(p_source_reference)>500) then
    raise exception 'Invalid collegial decision details' using errcode='22023';
  end if;
  if not app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor) then
    raise exception 'Only the active Secretary or temporarily activated Secretary Adjunct may record decision evidence'
      using errcode='42501';
  end if;
  if not exists(select 1 from public.user_accounts u where u.id=p_account_id and u.status='active') then
    raise exception 'The subject must have an active personal account' using errcode='22023';
  end if;
  insert into public.organization_membership_decisions(
    organization_id,account_id,decision_kind,decision_outcome,decided_on,
    competent_body,recorded_by_account_id,source_reference
  ) values(p_organization_id,p_account_id,p_decision_kind,p_decision_outcome,p_decided_on,
    pg_catalog.btrim(p_competent_body),v_actor,p_source_reference)
  returning id into v_id;
  perform app_private.write_audit_event(v_actor,'organization.membership_decision_recorded',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('decision_id',v_id,'subject_account_id',p_account_id,
      'decision_kind',p_decision_kind,'decision_outcome',p_decision_outcome),null);
  return v_id;
end;
$$;

create or replace function public.renew_organization_membership(
  p_organization_id uuid,p_account_id uuid,p_effective_on date,
  p_source_reference text default null
) returns void language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_membership_id uuid; v_outcome text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_effective_on is null or p_effective_on>current_date
    or (p_source_reference is not null and pg_catalog.char_length(p_source_reference)>500) then
    raise exception 'Invalid membership renewal details' using errcode='22023';
  end if;
  if not app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor) then
    raise exception 'Only the active Secretary or temporarily activated Secretary Adjunct may administer membership'
      using errcode='42501';
  end if;
  select m.id into v_membership_id
  from public.organization_memberships m
  where m.organization_id=p_organization_id and m.account_id=p_account_id and m.status='active'
  for update;
  if not found then raise exception 'An active membership is required for renewal' using errcode='P0002'; end if;

  select d.decision_outcome into v_outcome
  from public.organization_membership_decisions d
  where d.organization_id=p_organization_id and d.account_id=p_account_id
    and d.decision_kind='renewal' and d.decided_on<=p_effective_on
  order by d.decided_on desc,d.recorded_at desc,d.id desc limit 1;
  if v_outcome='refused' then
    raise exception 'A contrary collegial renewal decision prevents renewal' using errcode='42501';
  end if;

  insert into public.organization_membership_events(
    membership_id,organization_id,account_id,event_type,effective_on,
    actor_account_id,source_kind,source_reference
  ) values(v_membership_id,p_organization_id,p_account_id,'membership_renewed',
    p_effective_on,v_actor,'administrative_record',p_source_reference);
  perform app_private.write_audit_event(v_actor,'organization.membership_renewed',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('membership_id',v_membership_id,
      'subject_account_id',p_account_id,'effective_on',p_effective_on),null);
end;
$$;

comment on function public.record_organization_application_decision(uuid,text,date,text,text) is
  'Active Secretary or explicitly activated Secretary Adjunct may only transcribe a prior competent-body decision; unauthorized callers cannot probe application identifiers.';
comment on function public.record_organization_membership_decision(uuid,uuid,text,text,date,text,text) is
  'Active Secretary or explicitly activated Secretary Adjunct may transcribe decision evidence; no decision authority is conferred.';
comment on function public.renew_organization_membership(uuid,uuid,date,text) is
  'Active Secretary or explicitly activated Secretary Adjunct may record routine renewal absent a contrary competent decision.';
commit;