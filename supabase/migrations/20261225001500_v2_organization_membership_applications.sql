-- Archery Manager V2 — Lot 1: membership application intake and decision linkage.
-- A declined application remains immutable; a later application is a new record.
begin;

create table public.organization_membership_applications (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  account_id uuid not null references public.user_accounts(id) on delete restrict,
  status text not null default 'submitted',
  submitted_at timestamptz not null default pg_catalog.clock_timestamp(),
  decided_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_membership_applications_status_check
    check (status in ('submitted','approved','refused','withdrawn')),
  constraint organization_membership_applications_lifecycle_check
    check (
      (status='submitted' and decided_at is null and withdrawn_at is null)
      or (status in ('approved','refused') and decided_at is not null and withdrawn_at is null)
      or (status='withdrawn' and decided_at is null and withdrawn_at is not null)
    )
);
comment on table public.organization_membership_applications is
  'Immutable individual application records. A refused or withdrawn application remains in history; a later submission creates a distinct row.';
create unique index organization_membership_applications_one_open_idx
  on public.organization_membership_applications(organization_id,account_id)
  where status in ('submitted','approved');
create index organization_membership_applications_org_status_idx
  on public.organization_membership_applications(organization_id,status,submitted_at desc);
create index organization_membership_applications_account_idx
  on public.organization_membership_applications(account_id,submitted_at desc);

alter table public.organization_membership_decisions
  add column application_id uuid references public.organization_membership_applications(id) on delete restrict;
create unique index organization_membership_decisions_application_idx
  on public.organization_membership_decisions(application_id)
  where application_id is not null;
comment on column public.organization_membership_decisions.application_id is
  'Application to which an initial-admission decision relates. Null for historical or renewal decisions.';

create function public.submit_organization_membership_application(p_organization_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_id uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if not exists(select 1 from public.organizations o where o.id=p_organization_id and o.verification_status='verified') then
    raise exception 'Only a verified organization can receive membership applications' using errcode='42501';
  end if;
  if exists(select 1 from public.organization_memberships m where m.organization_id=p_organization_id and m.account_id=v_actor and m.status='active') then
    raise exception 'An active membership already exists' using errcode='23505';
  end if;
  insert into public.organization_membership_applications(organization_id,account_id)
  values(p_organization_id,v_actor) returning id into v_id;
  perform app_private.write_audit_event(v_actor,'organization.membership_application_submitted',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('application_id',v_id),null);
  return v_id;
end;
$$;

create function public.withdraw_organization_membership_application(p_application_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_org uuid;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  update public.organization_membership_applications
    set status='withdrawn',withdrawn_at=pg_catalog.clock_timestamp()
    where id=p_application_id and account_id=v_actor and status='submitted'
    returning organization_id into v_org;
  if not found then raise exception 'No withdrawable application belongs to this account' using errcode='P0002'; end if;
  perform app_private.write_audit_event(v_actor,'organization.membership_application_withdrawn',
    'organization',v_org,'success',
    pg_catalog.jsonb_build_object('application_id',p_application_id),null);
end;
$$;

create function public.record_organization_application_decision(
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
  if not exists(
    select 1 from public.organization_memberships m
    join public.organization_office_assignments a on a.organization_id=m.organization_id
      and a.account_id=m.account_id and a.office_code='secretary' and a.status='active'
    where m.organization_id=v_app.organization_id and m.account_id=v_actor and m.status='active'
  ) then raise exception 'Only the active organization Secretary may record the competent body decision' using errcode='42501'; end if;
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

create function public.get_my_organization_membership_applications()
returns table(application_id uuid,organization_id uuid,organization_name text,status text,submitted_at timestamptz,decided_at timestamptz,withdrawn_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  return query select a.id,a.organization_id,o.display_name,a.status,a.submitted_at,a.decided_at,a.withdrawn_at
    from public.organization_membership_applications a
    join public.organizations o on o.id=a.organization_id
    where a.account_id=v_actor order by a.submitted_at desc,a.id desc;
end;
$$;

alter table public.organization_membership_applications enable row level security;
alter table public.organization_membership_applications force row level security;
revoke all on table public.organization_membership_applications from public,anon,authenticated,service_role;
grant select,insert,update on table public.organization_membership_applications to service_role;

revoke all on function public.submit_organization_membership_application(uuid) from public,anon,authenticated,service_role;
revoke all on function public.withdraw_organization_membership_application(uuid) from public,anon,authenticated,service_role;
revoke all on function public.record_organization_application_decision(uuid,text,date,text,text) from public,anon,authenticated,service_role;
revoke all on function public.get_my_organization_membership_applications() from public,anon,authenticated,service_role;
grant execute on function public.submit_organization_membership_application(uuid) to authenticated;
grant execute on function public.withdraw_organization_membership_application(uuid) to authenticated;
grant execute on function public.record_organization_application_decision(uuid,text,date,text,text) to authenticated;
grant execute on function public.get_my_organization_membership_applications() to authenticated;

comment on function public.submit_organization_membership_application(uuid) is
  'Self-service application submission to a verified organization; it does not create membership or decide admission.';
comment on function public.withdraw_organization_membership_application(uuid) is
  'Applicant may withdraw only their own application while it is awaiting a decision.';
comment on function public.record_organization_application_decision(uuid,text,date,text,text) is
  'Secretary-only transcription of an already-made competent collegial decision; it does not confer decision authority.';
comment on function public.get_my_organization_membership_applications() is
  'Returns only the authenticated applicant own application history.';
commit;
