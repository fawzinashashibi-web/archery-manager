-- Require a prior favourable collegial decision when admitting a local member
-- who does not yet have a personal Archer account.
begin;

create table public.organization_local_member_decisions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  member_record_id uuid not null references public.organization_member_records(id) on delete restrict,
  decision_kind text not null,
  decision_outcome text not null,
  decided_on date not null,
  competent_body text not null,
  recorded_by_account_id uuid references public.user_accounts(id) on delete set null,
  source_reference text,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_local_member_decisions_kind_check
    check (decision_kind in ('initial_admission','renewal')),
  constraint organization_local_member_decisions_outcome_check
    check (decision_outcome in ('approved','refused')),
  constraint organization_local_member_decisions_body_check
    check (competent_body = pg_catalog.btrim(competent_body)
      and pg_catalog.char_length(competent_body) between 2 and 160),
  constraint organization_local_member_decisions_reference_check
    check (source_reference is null or pg_catalog.char_length(source_reference) <= 500)
);

comment on table public.organization_local_member_decisions is
  'Append-only evidence of collegial admission and renewal decisions for local members without personal Archer accounts.';

create index organization_local_member_decisions_subject_idx
  on public.organization_local_member_decisions
    (organization_id, member_record_id, decision_kind, decided_on desc, recorded_at desc);

create function app_private.prevent_organization_local_member_decision_mutation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'Local member decisions are append-only' using errcode = '55000';
end;
$$;
revoke all on function app_private.prevent_organization_local_member_decision_mutation()
  from public, anon, authenticated, service_role;
create trigger organization_local_member_decisions_reject_row_mutation
before update or delete on public.organization_local_member_decisions
for each row execute function app_private.prevent_organization_local_member_decision_mutation();
create trigger organization_local_member_decisions_reject_truncate
before truncate on public.organization_local_member_decisions
for each statement execute function app_private.prevent_organization_local_member_decision_mutation();

alter table public.organization_local_member_decisions enable row level security;
alter table public.organization_local_member_decisions force row level security;
revoke all on table public.organization_local_member_decisions from public, anon, authenticated, service_role;
grant select, insert on table public.organization_local_member_decisions to service_role;

-- Disable the former admission path: it created an active period without
-- recording the competent body's decision.
revoke all on function public.create_organization_local_member_record(uuid,text,text,text,text,date)
  from public, anon, authenticated, service_role;

create or replace function public.create_organization_local_member_record_with_decision(
  p_organization_id uuid,
  p_first_name text,
  p_last_name text,
  p_email text,
  p_phone text,
  p_joined_on date,
  p_decided_on date,
  p_competent_body text,
  p_source_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_first text := pg_catalog.btrim(coalesce(p_first_name, ''));
  v_last text := pg_catalog.btrim(coalesce(p_last_name, ''));
  v_email text := nullif(pg_catalog.btrim(coalesce(p_email, '')), '');
  v_phone text := nullif(pg_catalog.btrim(coalesce(p_phone, '')), '');
  v_body text := pg_catalog.btrim(coalesce(p_competent_body, ''));
  v_record_id uuid;
  v_period_id uuid;
  v_decision_id uuid;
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
    raise exception 'Only an authorized President or Secretary may create local member records'
      using errcode = '42501';
  end if;

  if v_first = '' or pg_catalog.char_length(v_first) > 120
    or v_last = '' or pg_catalog.char_length(v_last) > 120 then
    raise exception 'First and last names are required and must not exceed 120 characters'
      using errcode = '22023';
  end if;
  if v_email is not null and pg_catalog.char_length(v_email) > 320 then
    raise exception 'Email must not exceed 320 characters' using errcode = '22023';
  end if;
  if v_phone is not null and pg_catalog.char_length(v_phone) > 40 then
    raise exception 'Phone must not exceed 40 characters' using errcode = '22023';
  end if;
  if p_joined_on is null or p_decided_on is null or p_decided_on > current_date
    or p_decided_on > p_joined_on then
    raise exception 'A valid prior or same-day admission decision is required'
      using errcode = '22023';
  end if;
  if v_body = '' or pg_catalog.char_length(v_body) > 160
    or (p_source_reference is not null and pg_catalog.char_length(p_source_reference) > 500) then
    raise exception 'Invalid competent body or decision reference' using errcode = '22023';
  end if;

  perform 1 from public.organizations o where o.id = p_organization_id for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  insert into public.organization_member_records (
    organization_id, first_name, last_name, email, phone, created_by_account_id
  ) values (
    p_organization_id, v_first, v_last, v_email, v_phone, v_actor
  ) returning id into v_record_id;

  insert into public.organization_local_member_decisions (
    organization_id, member_record_id, decision_kind, decision_outcome,
    decided_on, competent_body, recorded_by_account_id, source_reference
  ) values (
    p_organization_id, v_record_id, 'initial_admission', 'approved',
    p_decided_on, v_body, v_actor, nullif(pg_catalog.btrim(coalesce(p_source_reference, '')), '')
  ) returning id into v_decision_id;

  insert into public.organization_member_periods (
    member_record_id, joined_on, status
  ) values (
    v_record_id, p_joined_on, 'active'
  ) returning id into v_period_id;

  insert into public.organization_member_record_events (
    member_record_id, period_id, event_type, effective_on,
    actor_account_id, source_kind, source_reference, metadata
  ) values (
    v_record_id, v_period_id, 'membership_recorded', p_joined_on,
    v_actor, 'collegial_decision', v_decision_id::text,
    pg_catalog.jsonb_build_object('decision_id', v_decision_id, 'competent_body', v_body)
  );

  perform app_private.write_audit_event(
    v_actor,
    'organization.local_member_record_created',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'member_record_id', v_record_id,
      'linked_personal_account', false,
      'effective_on', p_joined_on,
      'decision_id', v_decision_id
    ),
    null
  );

  return v_record_id;
end;
$$;

revoke all on function public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text)
  to authenticated;

comment on function public.create_organization_local_member_record_with_decision(uuid,text,text,text,text,date,date,text,text) is
  'Secretary/President administrative transcription of an already-approved collegial admission, atomically recording immutable decision evidence and the local membership period.';

commit;
