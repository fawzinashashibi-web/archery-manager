-- Archery Manager V2
-- Lot 1 / Foundation — append-only audit event store.
-- This migration provides a restricted write path for trusted server operations.
-- It intentionally does not expose audit records to ordinary application users.

begin;

create table public.audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default pg_catalog.clock_timestamp(),
  actor_user_id uuid references auth.users (id) on delete set null,
  action text not null,
  resource_type text not null,
  resource_id uuid,
  outcome text not null default 'success',
  request_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  constraint audit_events_action_format_check
    check (action ~ '^[a-z][a-z0-9_.:-]{1,99}$'),
  constraint audit_events_resource_type_format_check
    check (resource_type ~ '^[a-z][a-z0-9_.:-]{1,79}$'),
  constraint audit_events_outcome_check
    check (outcome in ('success', 'denied', 'failure')),
  constraint audit_events_metadata_object_check
    check (pg_catalog.jsonb_typeof(metadata) = 'object'),
  constraint audit_events_metadata_size_check
    check (pg_catalog.octet_length(metadata::text) <= 8192)
);

comment on table public.audit_events is
  'Append-only technical and business audit trail. Metadata must be minimal and must not contain credentials, secrets or unnecessary personal data.';
comment on column public.audit_events.actor_user_id is
  'Authenticated person responsible for the event; NULL is reserved for system-originated events.';
comment on column public.audit_events.metadata is
  'Small structured metadata only. Never store passwords, tokens, secrets, medical data or full copies of business records here.';

create index audit_events_occurred_at_idx
  on public.audit_events (occurred_at desc);
create index audit_events_actor_occurred_at_idx
  on public.audit_events (actor_user_id, occurred_at desc)
  where actor_user_id is not null;
create index audit_events_resource_idx
  on public.audit_events (resource_type, resource_id, occurred_at desc)
  where resource_id is not null;

create function app_private.prevent_audit_event_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Audit events are append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_audit_event_mutation()
  from public, anon, authenticated;

create trigger audit_events_reject_row_mutation
before update or delete on public.audit_events
for each row execute function app_private.prevent_audit_event_mutation();

create trigger audit_events_reject_truncate
before truncate on public.audit_events
for each statement execute function app_private.prevent_audit_event_mutation();

create function app_private.write_audit_event(
  p_actor_user_id uuid,
  p_action text,
  p_resource_type text,
  p_resource_id uuid default null,
  p_outcome text default 'success',
  p_metadata jsonb default '{}'::jsonb,
  p_request_id uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_event_id bigint;
begin
  if p_metadata is null or pg_catalog.jsonb_typeof(p_metadata) <> 'object' then
    raise exception 'Audit metadata must be a JSON object'
      using errcode = '22023';
  end if;

  insert into public.audit_events (
    actor_user_id,
    action,
    resource_type,
    resource_id,
    outcome,
    request_id,
    metadata
  )
  values (
    p_actor_user_id,
    p_action,
    p_resource_type,
    p_resource_id,
    p_outcome,
    p_request_id,
    p_metadata
  )
  returning id into v_event_id;

  return v_event_id;
end;
$$;

revoke all on function app_private.write_audit_event(
  uuid, text, text, uuid, text, jsonb, uuid
) from public, anon, authenticated, service_role;

grant usage on schema app_private to service_role;

grant execute on function app_private.write_audit_event(
  uuid, text, text, uuid, text, jsonb, uuid
) to service_role;

alter table public.audit_events enable row level security;
alter table public.audit_events force row level security;

revoke all on table public.audit_events
  from public, anon, authenticated, service_role;
revoke all on sequence public.audit_events_id_seq
  from public, anon, authenticated, service_role;

commit;
