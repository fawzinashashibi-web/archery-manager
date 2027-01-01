-- Archery Manager V2
-- Lot 1 / Foundation — personal account identity and minimum secure access.
-- This migration intentionally does not create business profiles, organizations,
-- federations, memberships or management roles. Those depend on the approved
-- domain model and will be introduced in subsequent, separately tested migrations.

begin;

create type public.user_account_status as enum (
  'active',
  'closure_requested',
  'suspended',
  'closed'
);

create table public.user_accounts (
  id uuid primary key references auth.users (id) on delete cascade,
  status public.user_account_status not null default 'active',
  closure_requested_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint user_accounts_closure_dates_check check (
    (status <> 'closure_requested' or closure_requested_at is not null)
    and (status <> 'closed' or closed_at is not null)
  )
);

comment on table public.user_accounts is
  'Application lifecycle record for one personal account. Authentication credentials remain exclusively in Supabase Auth.';
comment on column public.user_accounts.id is
  'Same UUID as auth.users.id; never accepted from an untrusted client as proof of identity.';
comment on column public.user_accounts.status is
  'Lifecycle status. Client-side users cannot modify this field directly.';

create index user_accounts_status_idx on public.user_accounts (status);

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;

create function app_private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

revoke all on function app_private.set_updated_at() from public, anon, authenticated;

create function app_private.create_user_account()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_accounts (id)
  values (new.id)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function app_private.create_user_account() from public, anon, authenticated;

create trigger on_auth_user_created_create_app_account
after insert on auth.users
for each row execute function app_private.create_user_account();

create trigger user_accounts_set_updated_at
before update on public.user_accounts
for each row execute function app_private.set_updated_at();

alter table public.user_accounts enable row level security;
alter table public.user_accounts force row level security;

revoke all on table public.user_accounts from public, anon, authenticated;
grant select on table public.user_accounts to authenticated;

create policy "users_can_read_their_own_account"
on public.user_accounts
for select
to authenticated
using ((select auth.uid()) = id);

-- No INSERT, UPDATE or DELETE policy is intentionally defined for authenticated
-- users. Account lifecycle transitions will be exposed through narrowly scoped,
-- audited server-side operations in a later migration.

commit;
