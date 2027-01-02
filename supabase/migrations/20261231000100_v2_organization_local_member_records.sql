-- Archery Manager V2
-- Local organization member records, independent from personal Archer accounts.
-- Existing account-linked memberships are backfilled without deleting or rewriting
-- their source rows. New local periods and events use this stable member identity.

begin;

create table public.organization_member_records (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  linked_account_id uuid
    references public.user_accounts (id) on delete restrict,
  first_name text,
  last_name text,
  email text,
  phone text,
  created_by_account_id uuid
    references public.user_accounts (id) on delete set null,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint organization_member_records_name_check check (
    (first_name is null or (first_name = pg_catalog.btrim(first_name)
      and pg_catalog.char_length(first_name) between 1 and 120))
    and (last_name is null or (last_name = pg_catalog.btrim(last_name)
      and pg_catalog.char_length(last_name) between 1 and 120))
  ),
  constraint organization_member_records_email_check check (
    email is null or (email = pg_catalog.btrim(email)
      and pg_catalog.char_length(email) <= 320)
  ),
  constraint organization_member_records_phone_check check (
    phone is null or (phone = pg_catalog.btrim(phone)
      and pg_catalog.char_length(phone) <= 40)
  )
);

comment on table public.organization_member_records is
  'Organization-owned local member identity. A personal Archer account is optional and may be linked later.';
comment on column public.organization_member_records.linked_account_id is
  'Optional link to a personal account. A local member record does not create or imply an Archer account.';

create unique index organization_member_records_one_account_per_org_idx
  on public.organization_member_records (organization_id, linked_account_id)
  where linked_account_id is not null;
create index organization_member_records_org_name_idx
  on public.organization_member_records (organization_id, last_name, first_name);
create trigger organization_member_records_set_updated_at
before update on public.organization_member_records
for each row execute function app_private.set_updated_at();

create table public.organization_member_periods (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  member_record_id uuid not null
    references public.organization_member_records (id) on delete restrict,
  joined_on date not null,
  ended_on date,
  status text not null default 'active',
  legacy_membership_id uuid unique
    references public.organization_memberships (id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint organization_member_periods_status_check
    check (status in ('active', 'ended')),
  constraint organization_member_periods_dates_check check (
    (status = 'active' and ended_on is null)
    or (status = 'ended' and ended_on is not null and ended_on >= joined_on)
  )
);

comment on table public.organization_member_periods is
  'Membership periods attached to a stable local member record, including periods for people without a personal Archer account.';
comment on column public.organization_member_periods.legacy_membership_id is
  'One-way traceability to the original account-bound membership row during the transition; the original row is retained.';

create unique index organization_member_periods_one_active_idx
  on public.organization_member_periods (member_record_id)
  where status = 'active';
create index organization_member_periods_record_dates_idx
  on public.organization_member_periods (member_record_id, joined_on desc);
create trigger organization_member_periods_set_updated_at
before update on public.organization_member_periods
for each row execute function app_private.set_updated_at();

create table public.organization_member_record_events (
  id bigint generated always as identity primary key,
  member_record_id uuid not null
    references public.organization_member_records (id) on delete restrict,
  period_id uuid
    references public.organization_member_periods (id) on delete restrict,
  legacy_event_id bigint unique
    references public.organization_membership_events (id) on delete restrict,
  event_type text not null,
  effective_on date not null,
  actor_account_id uuid
    references public.user_accounts (id) on delete set null,
  source_kind text not null,
  source_reference text,
  metadata jsonb not null default '{}'::jsonb,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_member_record_events_type_check check (
    event_type in ('membership_recorded', 'membership_renewed',
      'resignation_recorded', 'membership_ended', 'membership_corrected')
  ),
  constraint organization_member_record_events_source_check check (
    source_kind in ('collegial_decision', 'member_declaration',
      'administrative_record', 'system')
  ),
  constraint organization_member_record_events_reference_check
    check (source_reference is null or pg_catalog.char_length(source_reference) <= 500),
  constraint organization_member_record_events_metadata_check check (
    pg_catalog.jsonb_typeof(metadata) = 'object'
    and pg_catalog.octet_length(metadata::text) <= 8192
  )
);

create index organization_member_record_events_timeline_idx
  on public.organization_member_record_events (member_record_id, effective_on desc, recorded_at desc);

create function app_private.prevent_organization_member_record_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Organization member record events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_member_record_event_mutation()
  from public, anon, authenticated, service_role;
create trigger organization_member_record_events_reject_row_mutation
before update or delete on public.organization_member_record_events
for each row execute function app_private.prevent_organization_member_record_event_mutation();
create trigger organization_member_record_events_reject_truncate
before truncate on public.organization_member_record_events
for each statement execute function app_private.prevent_organization_member_record_event_mutation();

-- Backfill one stable local record for each existing organization/account pair.
insert into public.organization_member_records (
  organization_id, linked_account_id, email, created_at
)
select m.organization_id, m.account_id, max(u.email)::text, min(m.created_at)
from public.organization_memberships m
left join auth.users u on u.id = m.account_id
group by m.organization_id, m.account_id;

-- Preserve every existing membership period and its original identifier.
insert into public.organization_member_periods (
  member_record_id, joined_on, ended_on, status, legacy_membership_id,
  created_at, updated_at
)
select r.id, m.joined_on, m.ended_on, m.status, m.id, m.created_at, m.updated_at
from public.organization_memberships m
join public.organization_member_records r
  on r.organization_id = m.organization_id
 and r.linked_account_id = m.account_id;

-- Copy the immutable event timeline, retaining a direct source-event reference.
insert into public.organization_member_record_events (
  member_record_id, period_id, legacy_event_id, event_type, effective_on,
  actor_account_id, source_kind, source_reference, metadata, recorded_at
)
select r.id, p.id, e.id, e.event_type, e.effective_on,
  e.actor_account_id, e.source_kind, e.source_reference, e.metadata, e.recorded_at
from public.organization_membership_events e
join public.organization_member_periods p on p.legacy_membership_id = e.membership_id
join public.organization_member_records r on r.id = p.member_record_id;

alter table public.organization_member_records enable row level security;
alter table public.organization_member_records force row level security;
alter table public.organization_member_periods enable row level security;
alter table public.organization_member_periods force row level security;
alter table public.organization_member_record_events enable row level security;
alter table public.organization_member_record_events force row level security;

revoke all on table public.organization_member_records,
  public.organization_member_periods, public.organization_member_record_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_member_record_events_id_seq
  from public, anon, authenticated, service_role;

-- Access is exposed only through narrowly scoped security-definer RPCs added
-- in the next implementation step. No direct client table access is granted.
grant select, insert, update on table public.organization_member_records to service_role;
grant select, insert, update on table public.organization_member_periods to service_role;
grant select, insert on table public.organization_member_record_events to service_role;
grant usage, select on sequence public.organization_member_record_events_id_seq to service_role;

commit;
