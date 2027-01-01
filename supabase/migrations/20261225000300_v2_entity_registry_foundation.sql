-- Archery Manager V2
-- Lot 1 / Foundation — organization and federation registries.
-- These are private registries only. Memberships, application roles and public
-- publication are intentionally handled by later migrations.

begin;

create table public.organizations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  display_name text not null,
  legal_name text,
  created_by_account_id uuid not null references public.user_accounts (id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint organizations_display_name_check
    check (
      display_name = pg_catalog.btrim(display_name)
      and pg_catalog.char_length(display_name) between 2 and 160
    ),
  constraint organizations_legal_name_check
    check (
      legal_name is null
      or (
        legal_name = pg_catalog.btrim(legal_name)
        and pg_catalog.char_length(legal_name) between 2 and 200
      )
    )
);

create table public.federations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  display_name text not null,
  legal_name text,
  created_by_account_id uuid not null references public.user_accounts (id) on delete restrict,
  created_at timestamptz not null default pg_catalog.now(),
  updated_at timestamptz not null default pg_catalog.now(),
  constraint federations_display_name_check
    check (
      display_name = pg_catalog.btrim(display_name)
      and pg_catalog.char_length(display_name) between 2 and 160
    ),
  constraint federations_legal_name_check
    check (
      legal_name is null
      or (
        legal_name = pg_catalog.btrim(legal_name)
        and pg_catalog.char_length(legal_name) between 2 and 200
      )
    )
);

comment on table public.organizations is
  'Private registry of clubs, companies and other archery organizations. Memberships and governance roles are stored separately.';
comment on table public.federations is
  'Private registry of federations. Federation governance and organization affiliations are stored separately.';
comment on column public.organizations.created_by_account_id is
  'Originating personal account; this field does not itself grant a governance role.';
comment on column public.federations.created_by_account_id is
  'Originating personal account; this field does not itself grant a governance role.';

create index organizations_created_by_idx
  on public.organizations (created_by_account_id, created_at desc);
create index federations_created_by_idx
  on public.federations (created_by_account_id, created_at desc);

create trigger organizations_set_updated_at
before update on public.organizations
for each row execute function app_private.set_updated_at();

create trigger federations_set_updated_at
before update on public.federations
for each row execute function app_private.set_updated_at();

alter table public.organizations enable row level security;
alter table public.organizations force row level security;
alter table public.federations enable row level security;
alter table public.federations force row level security;

revoke all on table public.organizations, public.federations
  from public, anon, authenticated;
grant all on table public.organizations, public.federations to service_role;

create function app_private.create_organization(
  p_display_name text,
  p_legal_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_status public.user_account_status;
  v_organization_id uuid;
begin
  v_actor := auth.uid();

  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select ua.status
    into v_status
    from public.user_accounts ua
    where ua.id = v_actor;

  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required'
      using errcode = '42501';
  end if;

  insert into public.organizations (
    display_name,
    legal_name,
    created_by_account_id
  )
  values (
    pg_catalog.btrim(p_display_name),
    nullif(pg_catalog.btrim(p_legal_name), ''),
    v_actor
  )
  returning id into v_organization_id;

  perform app_private.write_audit_event(
    v_actor,
    'organization.created',
    'organization',
    v_organization_id,
    'success',
    '{}'::jsonb,
    null
  );

  return v_organization_id;
end;
$$;

create function app_private.create_federation(
  p_display_name text,
  p_legal_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_status public.user_account_status;
  v_federation_id uuid;
begin
  v_actor := auth.uid();

  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select ua.status
    into v_status
    from public.user_accounts ua
    where ua.id = v_actor;

  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required'
      using errcode = '42501';
  end if;

  insert into public.federations (
    display_name,
    legal_name,
    created_by_account_id
  )
  values (
    pg_catalog.btrim(p_display_name),
    nullif(pg_catalog.btrim(p_legal_name), ''),
    v_actor
  )
  returning id into v_federation_id;

  perform app_private.write_audit_event(
    v_actor,
    'federation.created',
    'federation',
    v_federation_id,
    'success',
    '{}'::jsonb,
    null
  );

  return v_federation_id;
end;
$$;

revoke all on function app_private.create_organization(text, text)
  from public, anon, authenticated, service_role;
revoke all on function app_private.create_federation(text, text)
  from public, anon, authenticated, service_role;

grant usage on schema app_private to authenticated;
grant execute on function app_private.create_organization(text, text)
  to authenticated;
grant execute on function app_private.create_federation(text, text)
  to authenticated;

commit;
