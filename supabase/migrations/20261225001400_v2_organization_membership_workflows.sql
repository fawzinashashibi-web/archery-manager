-- Lot 1: secure organization membership administration.
-- The Secretary transcribes, but does not make, collegial decisions.
begin;

create function public.record_organization_membership_decision(
  p_organization_id uuid, p_account_id uuid, p_decision_kind text,
  p_decision_outcome text, p_decided_on date, p_competent_body text,
  p_source_reference text default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode = '42501';
  end if;
  if p_decision_kind not in ('initial_admission','renewal')
     or p_decision_outcome not in ('approved','refused')
     or p_decided_on is null or p_decided_on > current_date
     or p_competent_body is null
     or pg_catalog.char_length(pg_catalog.btrim(p_competent_body)) not between 2 and 160
     or (p_source_reference is not null and pg_catalog.char_length(p_source_reference)>500) then
    raise exception 'Invalid collegial decision details' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.organization_memberships m
    join public.organization_office_assignments a
      on a.organization_id=m.organization_id and a.account_id=m.account_id
     and a.office_code='secretary' and a.status='active'
    where m.organization_id=p_organization_id and m.account_id=v_actor and m.status='active'
  ) then raise exception 'Only the active organization Secretary may record decision evidence' using errcode='42501'; end if;
  if not exists (select 1 from public.user_accounts u where u.id=p_account_id and u.status='active') then
    raise exception 'The subject must have an active personal account' using errcode='22023';
  end if;
  insert into public.organization_membership_decisions(
    organization_id,account_id,decision_kind,decision_outcome,decided_on,
    competent_body,recorded_by_account_id,source_reference
  ) values (
    p_organization_id,p_account_id,p_decision_kind,p_decision_outcome,p_decided_on,
    pg_catalog.btrim(p_competent_body),v_actor,p_source_reference
  ) returning id into v_id;
  perform app_private.write_audit_event(v_actor,'organization.membership_decision_recorded',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('decision_id',v_id,'subject_account_id',p_account_id,
      'decision_kind',p_decision_kind,'decision_outcome',p_decision_outcome),null);
  return v_id;
end;
$$;

create function public.record_organization_membership(
  p_organization_id uuid,p_account_id uuid,p_effective_on date,p_decision_id uuid
) returns uuid
language plpgsql security definer set search_path = ''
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
  if not exists (
    select 1 from public.organization_memberships m
    join public.organization_office_assignments a
      on a.organization_id=m.organization_id and a.account_id=m.account_id
     and a.office_code='secretary' and a.status='active'
    where m.organization_id=p_organization_id and m.account_id=v_actor and m.status='active'
  ) then raise exception 'Only the active organization Secretary may administer membership' using errcode='42501'; end if;
  if not exists (
    select 1 from public.organization_membership_decisions d
    where d.id=p_decision_id and d.organization_id=p_organization_id
      and d.account_id=p_account_id and d.decision_kind='initial_admission'
      and d.decision_outcome='approved' and d.decided_on<=p_effective_on
  ) then raise exception 'A prior approved collegial admission decision is required' using errcode='42501'; end if;
  if not exists (select 1 from public.user_accounts u where u.id=p_account_id and u.status='active') then
    raise exception 'The applicant must have an active personal account' using errcode='22023';
  end if;
  insert into public.organization_memberships(
    organization_id,account_id,status,joined_on,created_by_account_id
  ) values (p_organization_id,p_account_id,'active',p_effective_on,v_actor)
  returning id into v_id;
  insert into public.organization_membership_events(
    membership_id,organization_id,account_id,event_type,effective_on,
    actor_account_id,source_kind,source_reference
  ) values(v_id,p_organization_id,p_account_id,'membership_recorded',
    p_effective_on,v_actor,'collegial_decision',p_decision_id::text);
  perform app_private.write_audit_event(v_actor,'organization.membership_recorded',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('membership_id',v_id,'subject_account_id',p_account_id,
      'decision_id',p_decision_id),null);
  return v_id;
end;
$$;

create function public.renew_organization_membership(
  p_organization_id uuid,p_account_id uuid,p_effective_on date,
  p_source_reference text default null
) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_membership_id uuid; v_outcome text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_effective_on is null or p_effective_on>current_date
     or (p_source_reference is not null and pg_catalog.char_length(p_source_reference)>500) then
    raise exception 'Invalid membership renewal details' using errcode='22023';
  end if;
  if not exists (
    select 1 from public.organization_memberships m
    join public.organization_office_assignments a
      on a.organization_id=m.organization_id and a.account_id=m.account_id
     and a.office_code='secretary' and a.status='active'
    where m.organization_id=p_organization_id and m.account_id=v_actor and m.status='active'
  ) then raise exception 'Only the active organization Secretary may administer membership' using errcode='42501'; end if;
  select m.id into v_membership_id from public.organization_memberships m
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

create function public.resign_from_organization(
  p_organization_id uuid,p_effective_on date default current_date
) returns void
language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_id uuid; v_joined date;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists (select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_effective_on is null or p_effective_on>current_date then
    raise exception 'Resignation date must not be in the future' using errcode='22023';
  end if;
  select m.id,m.joined_on into v_id,v_joined from public.organization_memberships m
  where m.organization_id=p_organization_id and m.account_id=v_actor and m.status='active'
  for update;
  if not found then raise exception 'No active membership exists for this account' using errcode='P0002'; end if;
  if p_effective_on<v_joined then raise exception 'Resignation date cannot precede membership start' using errcode='22023'; end if;
  update public.organization_memberships set status='ended',ended_on=p_effective_on where id=v_id;
  insert into public.organization_membership_events(
    membership_id,organization_id,account_id,event_type,effective_on,actor_account_id,source_kind
  ) values(v_id,p_organization_id,v_actor,'resignation_recorded',p_effective_on,v_actor,'member_declaration');
  perform app_private.write_audit_event(v_actor,'organization.membership_resigned',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('membership_id',v_id,'effective_on',p_effective_on),null);
end;
$$;

revoke all on function public.record_organization_membership_decision(uuid,uuid,text,text,date,text,text) from public,anon,authenticated,service_role;
revoke all on function public.record_organization_membership(uuid,uuid,date,uuid) from public,anon,authenticated,service_role;
revoke all on function public.renew_organization_membership(uuid,uuid,date,text) from public,anon,authenticated,service_role;
revoke all on function public.resign_from_organization(uuid,date) from public,anon,authenticated,service_role;
grant execute on function public.record_organization_membership_decision(uuid,uuid,text,text,date,text,text) to authenticated;
grant execute on function public.record_organization_membership(uuid,uuid,date,uuid) to authenticated;
grant execute on function public.renew_organization_membership(uuid,uuid,date,text) to authenticated;
grant execute on function public.resign_from_organization(uuid,date) to authenticated;

comment on function public.record_organization_membership_decision(uuid,uuid,text,text,date,text,text) is
  'Secretary-only transcription of a decision already made by the competent collegial body; no decision authority is conferred.';
comment on function public.record_organization_membership(uuid,uuid,date,uuid) is
  'Secretary-only admission administration requiring prior approved decision evidence for the same organization and applicant.';
comment on function public.renew_organization_membership(uuid,uuid,date,text) is
  'Secretary-only renewal record; a new decision is unnecessary unless the latest competent renewal decision is contrary.';
comment on function public.resign_from_organization(uuid,date) is
  'Self-service resignation based on the authenticated member declaration, without President approval.';
commit;
