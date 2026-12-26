-- Archery Manager V2
-- Ensure legacy membership and governance RPCs also honor effective
-- organization-space access, including suspension and revocation.
begin;

create or replace function public.record_organization_membership_decision(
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
  if not app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor) then raise exception 'Only the active organization Secretary may record decision evidence' using errcode='42501'; end if;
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

create or replace function public.record_organization_membership(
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
  if not app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor) then raise exception 'Only the active organization Secretary may administer membership' using errcode='42501'; end if;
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

create or replace function public.renew_organization_membership(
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
  if not app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor) then raise exception 'Only the active organization Secretary may administer membership' using errcode='42501'; end if;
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
  if not app_private.has_secretary_membership_admin_authority(v_app.organization_id, v_actor) then raise exception 'Only the active organization Secretary may record the competent body decision' using errcode='42501'; end if;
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
  if not app_private.has_secretary_membership_admin_authority(p_organization_id, v_actor) then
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

create or replace function public.assign_organization_application_responsibility(
  p_organization_id uuid,
  p_account_id uuid,
  p_responsibility_code text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_assignment_id uuid;
  v_existing_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if p_responsibility_code is null or p_responsibility_code not in ('secretary', 'treasurer', 'it_manager', 'vice_president') then
    raise exception 'Only Secretary, Treasurer, IT manager or Vice-President can be nominated here'
      using errcode = '22023';
  end if;
  if p_account_id is null then
    raise exception 'A member account is required' using errcode = '22023';
  end if;

  perform 1 from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  if not app_private.has_organization_member_space_access(p_organization_id, v_actor)
    or not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the active President may nominate application responsibilities or the currently delegated Vice-President may perform this operation'
      using errcode = '42501';
  end if;
  if p_account_id = v_actor and not (
    p_responsibility_code = 'secretary'
    and exists (
      select 1 from public.organization_office_assignments president
      where president.organization_id = p_organization_id
        and president.account_id = v_actor
        and president.office_code = 'president'
        and president.status = 'active'
        and president.assigned_on <= current_date
    )
  ) then
    raise exception 'A delegated Vice-President cannot grant themselves an application responsibility; the President may hold the Secretary responsibility in addition to the presidency'
      using errcode = '42501';
  end if;


  if p_responsibility_code = 'vice_president' and not exists (
    select 1
    from public.organization_office_assignments p
    where p.organization_id = p_organization_id
      and p.account_id = v_actor
      and p.office_code = 'president'
      and p.status = 'active'
      and p.assigned_on <= current_date
  ) then
    raise exception 'A delegated Vice-President cannot appoint or replace the Vice-President designation'
      using errcode = '42501';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
     and m.joined_on <= current_date
    where u.id = p_account_id and u.status = 'active'
  ) then
    raise exception 'The nominated person must have an active personal account and active organization membership'
      using errcode = '23514';
  end if;

  select a.id into v_existing_id
  from public.organization_office_assignments a
  where a.organization_id = p_organization_id
    and a.office_code = p_responsibility_code
    and a.status = 'active'
  for update;

  if v_existing_id is not null then
    if exists (
      select 1 from public.organization_office_assignments a
      where a.id = v_existing_id and a.account_id = p_account_id
    ) then
      return v_existing_id;
    end if;

    update public.organization_office_assignments
    set status = 'ended',
        ended_on = current_date,
        ended_by_account_id = v_actor,
        end_reason = 'Responsabilité réattribuée par le Président'
    where id = v_existing_id;
  end if;

  insert into public.organization_office_assignments (
    organization_id, account_id, office_code, assigned_on, assigned_by_account_id
  ) values (
    p_organization_id, p_account_id, p_responsibility_code, current_date, v_actor
  )
  returning id into v_assignment_id;

  perform app_private.write_audit_event(
    v_actor,
    'organization.responsibility.assigned',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'assignment_id', v_assignment_id,
      'account_id', p_account_id,
      'responsibility_code', p_responsibility_code
    ),
    null
  );

  return v_assignment_id;
end;
$$;

create or replace function public.end_organization_application_responsibility(
  p_organization_id uuid,
  p_assignment_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_assignment public.organization_office_assignments%rowtype;
  v_reason text := pg_catalog.btrim(p_reason);
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'A reason of 3 to 500 characters is required'
      using errcode = '22023';
  end if;

  perform 1 from public.organizations
  where id = p_organization_id
  for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  if not app_private.has_organization_member_space_access(p_organization_id, v_actor)
    or not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the active President may revoke application responsibilities or the currently delegated Vice-President may perform this operation'
      using errcode = '42501';
  end if;

  select * into v_assignment
  from public.organization_office_assignments
  where id = p_assignment_id
    and organization_id = p_organization_id
    and status = 'active'
  for update;

  if not found then
    raise exception 'Active responsibility not found' using errcode = 'P0002';
  end if;
  if v_assignment.office_code = 'president' then
    raise exception 'The President cannot revoke their own President responsibility through this operation'
      using errcode = '42501';
  end if;

  if v_assignment.office_code = 'vice_president'
    and v_assignment.account_id = v_actor
    and not exists (
      select 1
      from public.organization_office_assignments p
      where p.organization_id = p_organization_id
        and p.account_id = v_actor
        and p.office_code = 'president'
        and p.status = 'active'
        and p.assigned_on <= current_date
    )
  then
    raise exception 'A delegated Vice-President cannot revoke their own Vice-President designation'
      using errcode = '42501';
  end if;

  update public.organization_office_assignments
  set status = 'ended',
      ended_on = current_date,
      ended_by_account_id = v_actor,
      end_reason = v_reason
  where id = p_assignment_id;

  perform app_private.write_audit_event(
    v_actor,
    'organization.responsibility.revoked',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'assignment_id', p_assignment_id,
      'account_id', v_assignment.account_id,
      'responsibility_code', v_assignment.office_code
    ),
    null
  );
end;
$$;

comment on function public.record_organization_membership_decision(uuid,uuid,text,text,date,text,text) is
  'Secretary or explicitly activated Secretary Adjunct may transcribe collegial decision evidence only while holding effective Organization space access.';
comment on function public.record_organization_membership(uuid,uuid,date,uuid) is
  'Secretary or explicitly activated Secretary Adjunct may record an approved membership only while holding effective Organization space access.';
comment on function public.renew_organization_membership(uuid,uuid,date,text) is
  'Secretary or explicitly activated Secretary Adjunct may record renewal only while holding effective Organization space access.';
comment on function public.get_organization_membership_application_queue(uuid) is
  'Active Secretary or explicitly activated Secretary Adjunct may consult the pending application queue only while holding effective Organization space access.';
comment on function public.assign_organization_application_responsibility(uuid,uuid,text) is
  'President or currently delegated Vice-President may nominate application responsibilities only while holding effective Organization space access.';
comment on function public.end_organization_application_responsibility(uuid,uuid,text) is
  'President or currently delegated Vice-President may end non-President application responsibilities only while holding effective Organization space access.';

commit;
