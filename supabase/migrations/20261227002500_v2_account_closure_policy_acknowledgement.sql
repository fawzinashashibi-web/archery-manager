-- Archery Manager V2
-- Lot 1 — explicit acknowledgement of the 30-day governance closure policy.

begin;

alter table public.user_accounts
  add column closure_policy_version text,
  add column closure_policy_accepted_at timestamptz,
  add constraint user_accounts_closure_policy_acceptance_check
    check (
      (closure_policy_version is null and closure_policy_accepted_at is null)
      or
      (closure_policy_version = 'v1-2026-12-27' and closure_policy_accepted_at is not null)
    );

comment on column public.user_accounts.closure_policy_version is
  'Version of the 30-day governance account-closure policy explicitly accepted during personal account creation.';
comment on column public.user_accounts.closure_policy_accepted_at is
  'Server-recorded timestamp of the policy acceptance assertion submitted with the Auth signup metadata.';

create or replace function app_private.create_user_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_policy_version text;
begin
  v_policy_version := case
    when new.raw_user_meta_data ->> 'account_closure_policy_version' = 'v1-2026-12-27'
      then 'v1-2026-12-27'
    else null
  end;

  insert into public.user_accounts (
    id, closure_policy_version, closure_policy_accepted_at
  ) values (
    new.id,
    v_policy_version,
    case when v_policy_version is null then null else pg_catalog.clock_timestamp() end
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

alter table public.account_closure_requests
  add column policy_acknowledged_at timestamptz;

comment on column public.account_closure_requests.policy_acknowledged_at is
  'Server-recorded timestamp confirming that the account holder reiterated the closure policy immediately before submitting this request.';

alter function public.request_account_closure()
  rename to request_account_closure_without_acknowledgement;

revoke all on function public.request_account_closure_without_acknowledgement()
  from public, anon, authenticated, service_role;

create function public.request_account_closure(
  p_policy_acknowledged boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_request_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if p_policy_acknowledged is distinct from true then
    raise exception 'The account-closure policy must be explicitly acknowledged'
      using errcode = '22023';
  end if;

  v_request_id := public.request_account_closure_without_acknowledgement();

  update public.account_closure_requests
  set policy_acknowledged_at = pg_catalog.clock_timestamp()
  where id = v_request_id
    and account_id = v_actor
    and status = 'pending';

  if not found then
    raise exception 'The account closure request could not be acknowledged'
      using errcode = 'P0002';
  end if;

  return v_request_id;
end;
$$;

revoke all on function public.request_account_closure(boolean)
  from public, anon, authenticated, service_role;
grant execute on function public.request_account_closure(boolean)
  to authenticated;

commit;
