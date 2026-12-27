-- Archery Manager V2
-- Lot 1 / Foundation — organization membership records and immutable history.
--
-- This migration stores confirmed membership facts only. Application intake,
-- collegial admission decisions, annual renewal workflows and secretary-side
-- administration are deliberately not exposed by this schema migration.

begin;

create table public.organization_memberships (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  status text not null default 'active',
  joined_on date not null,
  ended_on date,
  created_by_account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint organization_memberships_status_check
    check (status in ('active', 'ended')),
  constraint organization_memberships_dates_check
    check (
      (status = 'active' and ended_on is null)
      or (status = 'ended' and ended_on is not null and ended_on >= joined_on)
    )
);

comment on table public.organization_memberships is
  'Confirmed membership periods linking a personal account to an organization. Application and collegial decision workflows are separate.';
comment on column public.organization_memberships.created_by_account_id is
  'Account that recorded the membership; this does not confer governance authority.';
comment on column public.organization_memberships.status is
  'Current state of this membership period only. Historical periods remain stored when membership ends.';

create unique index organization_memberships_one_active_idx
  on public.organization_memberships (organization_id, account_id)
  where status = 'active';

create index organization_memberships_account_idx
  on public.organization_memberships (account_id, status, joined_on desc);

create index organization_memberships_org_idx
  on public.organization_memberships (organization_id, status, joined_on desc);

create trigger organization_memberships_set_updated_at
before update on public.organization_memberships
for each row execute function app_private.set_updated_at();

create table public.organization_membership_events (
  id bigint generated always as identity primary key,
  membership_id uuid not null
    references public.organization_memberships (id) on delete restrict,
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  event_type text not null,
  effective_on date not null,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  actor_account_id uuid
    references public.user_accounts (id) on delete set null,
  source_kind text not null,
  source_reference text,
  metadata jsonb not null default '{}'::jsonb,
  constraint organization_membership_events_type_check
    check (event_type in (
      'membership_recorded',
      'membership_renewed',
      'resignation_recorded',
      'membership_ended',
      'membership_corrected'
    )),
  constraint organization_membership_events_source_check
    check (source_kind in (
      'collegial_decision',
      'member_declaration',
      'administrative_record',
      'system'
    )),
  constraint organization_membership_events_source_reference_check
    check (source_reference is null or pg_catalog.char_length(source_reference) <= 500),
  constraint organization_membership_events_metadata_check
    check (
      pg_catalog.jsonb_typeof(metadata) = 'object'
      and pg_catalog.octet_length(metadata::text) <= 8192
    )
);

comment on table public.organization_membership_events is
  'Append-only business history for confirmed organization membership periods. Decision evidence is referenced, not inferred from the event actor.';
comment on column public.organization_membership_events.actor_account_id is
  'Account that recorded the event. Recording an administrative event does not imply authority to make the underlying collegial decision.';
comment on column public.organization_membership_events.source_reference is
  'Optional restricted reference to the source decision or declaration; do not store sensitive document contents here.';

create index organization_membership_events_membership_idx
  on public.organization_membership_events (membership_id, effective_on, recorded_at);
create index organization_membership_events_account_idx
  on public.organization_membership_events (account_id, recorded_at desc);

create function app_private.prevent_organization_membership_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Organization membership events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_membership_event_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_membership_events_reject_row_mutation
before update or delete on public.organization_membership_events
for each row execute function app_private.prevent_organization_membership_event_mutation();

create trigger organization_membership_events_reject_truncate
before truncate on public.organization_membership_events
for each statement execute function app_private.prevent_organization_membership_event_mutation();

alter table public.organization_memberships enable row level security;
alter table public.organization_memberships force row level security;
alter table public.organization_membership_events enable row level security;
alter table public.organization_membership_events force row level security;

revoke all on table public.organization_memberships, public.organization_membership_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.organization_membership_events_id_seq
  from public, anon, authenticated, service_role;

grant select, insert, update on table public.organization_memberships to service_role;
grant select, insert on table public.organization_membership_events to service_role;
grant usage, select on sequence public.organization_membership_events_id_seq to service_role;

commit;
