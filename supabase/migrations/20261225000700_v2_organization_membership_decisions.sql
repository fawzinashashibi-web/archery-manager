-- Archery Manager V2
-- Lot 1 / Foundation — traceable collegial decisions for organization membership.
--
-- This is an evidence register, not an application workflow. It records the
-- decision made by the competent collegial body separately from the account
-- that later performs the administrative operation in Archery Manager.

begin;

create table public.organization_membership_decisions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null
    references public.organizations (id) on delete restrict,
  account_id uuid not null
    references public.user_accounts (id) on delete restrict,
  decision_kind text not null,
  decision_outcome text not null,
  decided_on date not null,
  competent_body text not null,
  recorded_by_account_id uuid
    references public.user_accounts (id) on delete set null,
  source_reference text,
  recorded_at timestamptz not null default pg_catalog.clock_timestamp(),
  metadata jsonb not null default '{}'::jsonb,
  constraint organization_membership_decisions_kind_check
    check (decision_kind in ('initial_admission', 'renewal')),
  constraint organization_membership_decisions_outcome_check
    check (decision_outcome in ('approved', 'refused')),
  constraint organization_membership_decisions_body_check
    check (
      competent_body = pg_catalog.btrim(competent_body)
      and pg_catalog.char_length(competent_body) between 2 and 160
    ),
  constraint organization_membership_decisions_reference_check
    check (source_reference is null or pg_catalog.char_length(source_reference) <= 500),
  constraint organization_membership_decisions_metadata_check
    check (
      pg_catalog.jsonb_typeof(metadata) = 'object'
      and pg_catalog.octet_length(metadata::text) <= 8192
    )
);

comment on table public.organization_membership_decisions is
  'Restricted evidence register of collegial decisions on initial admission and renewal. It is separate from administrative membership records.';
comment on column public.organization_membership_decisions.recorded_by_account_id is
  'Account that transcribed the decision into Archery Manager; it is not necessarily a member of the competent body and has no decision authority by virtue of this field.';
comment on column public.organization_membership_decisions.source_reference is
  'Restricted reference to the meeting, minutes or other authoritative record. Store no full minutes or unnecessary personal data in this table.';

create index organization_membership_decisions_subject_idx
  on public.organization_membership_decisions
    (organization_id, account_id, decided_on desc, recorded_at desc);

create function app_private.prevent_organization_membership_decision_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Organization membership decisions are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_organization_membership_decision_mutation()
  from public, anon, authenticated, service_role;

create trigger organization_membership_decisions_reject_row_mutation
before update or delete on public.organization_membership_decisions
for each row execute function app_private.prevent_organization_membership_decision_mutation();

create trigger organization_membership_decisions_reject_truncate
before truncate on public.organization_membership_decisions
for each statement execute function app_private.prevent_organization_membership_decision_mutation();

alter table public.organization_membership_decisions enable row level security;
alter table public.organization_membership_decisions force row level security;

revoke all on table public.organization_membership_decisions
  from public, anon, authenticated, service_role;
grant select, insert on table public.organization_membership_decisions to service_role;

commit;
