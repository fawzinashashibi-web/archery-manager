-- Archery Manager V2
-- Functional responsibilities and Organization inventory foundation.
begin;

create table public.organization_functional_responsibilities (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  title text not null,
  description text,
  responsibility_key text,
  is_custom boolean not null default true,
  status text not null default 'active',
  created_by_account_id uuid references public.user_accounts(id) on delete set null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_functional_responsibilities_title_check
    check (title = pg_catalog.btrim(title) and pg_catalog.char_length(title) between 2 and 120),
  constraint organization_functional_responsibilities_description_check
    check (description is null or pg_catalog.char_length(description) <= 2000),
  constraint organization_functional_responsibilities_key_check
    check (responsibility_key is null or responsibility_key ~ '^[a-z][a-z0-9_]{1,79}$'),
  constraint organization_functional_responsibilities_origin_check
    check ((is_custom and responsibility_key is null) or (not is_custom and responsibility_key is not null)),
  constraint organization_functional_responsibilities_status_check
    check (status in ('active', 'inactive'))
);
comment on table public.organization_functional_responsibilities is
  'Organization-specific functional responsibilities. Distinct from statutory office assignments and independent of the people assigned to them.';
comment on column public.organization_functional_responsibilities.responsibility_key is
  'Stable key for an application-provided responsibility; custom responsibilities use a null key and a title chosen by the Organization.';
create unique index organization_functional_responsibilities_key_unique
  on public.organization_functional_responsibilities(organization_id, responsibility_key)
  where responsibility_key is not null;
create unique index organization_functional_responsibilities_custom_title_unique
  on public.organization_functional_responsibilities(organization_id, pg_catalog.lower(title))
  where is_custom;
create index organization_functional_responsibilities_org_status_idx
  on public.organization_functional_responsibilities(organization_id, status);
create trigger organization_functional_responsibilities_set_updated_at
before update on public.organization_functional_responsibilities
for each row execute function app_private.set_updated_at();

create table public.organization_functional_responsibility_assignments (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  responsibility_id uuid not null references public.organization_functional_responsibilities(id) on delete restrict,
  account_id uuid not null references public.user_accounts(id) on delete restrict,
  assigned_on date not null default current_date,
  assigned_by_account_id uuid not null references public.user_accounts(id) on delete restrict,
  ended_on date,
  ended_by_account_id uuid references public.user_accounts(id) on delete restrict,
  end_reason text,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_functional_responsibility_assignments_lifecycle_check
    check (
      (ended_on is null and ended_by_account_id is null and end_reason is null)
      or (ended_on is not null and ended_on >= assigned_on
        and ended_by_account_id is not null
        and end_reason is not null
        and pg_catalog.char_length(pg_catalog.btrim(end_reason)) between 3 and 500)
    )
);
comment on table public.organization_functional_responsibility_assignments is
  'Historical assignments of functional responsibilities to active Organization members. A person may hold several responsibilities and a responsibility may be shared by several people.';
create unique index organization_functional_responsibility_assignments_active_unique
  on public.organization_functional_responsibility_assignments(responsibility_id, account_id)
  where ended_on is null;
create index organization_functional_responsibility_assignments_account_idx
  on public.organization_functional_responsibility_assignments(organization_id, account_id)
  where ended_on is null;

create function app_private.validate_functional_responsibility_assignment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if not exists (
      select 1
      from public.organization_functional_responsibilities r
      join public.organization_memberships m
        on m.organization_id = r.organization_id
       and m.account_id = new.account_id
       and m.status = 'active'
       and m.joined_on <= current_date
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      where r.id = new.responsibility_id
        and r.organization_id = new.organization_id
        and r.status = 'active'
    ) then
      raise exception 'A functional responsibility can only be assigned to an active member of the same Organization'
        using errcode = '23514';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' and (
    new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.responsibility_id is distinct from old.responsibility_id
    or new.account_id is distinct from old.account_id
    or new.assigned_on is distinct from old.assigned_on
    or new.assigned_by_account_id is distinct from old.assigned_by_account_id
    or new.created_at is distinct from old.created_at
    or old.ended_on is not null
  ) then
    raise exception 'Functional responsibility assignment history is immutable except for its first end date'
      using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_functional_responsibility_assignment()
  from public, anon, authenticated, service_role;
create trigger organization_functional_responsibility_assignments_validate
before insert or update on public.organization_functional_responsibility_assignments
for each row execute function app_private.validate_functional_responsibility_assignment();

create table public.organization_inventory_items (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  inventory_category text not null,
  name text not null,
  description text not null,
  visibility text not null default 'protected',
  details jsonb not null default '{}'::jsonb,
  created_by_account_id uuid references public.user_accounts(id) on delete set null,
  updated_by_account_id uuid references public.user_accounts(id) on delete set null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_inventory_items_category_check
    check (inventory_category in ('archery_equipment', 'workshop_equipment', 'targets_supports')),
  constraint organization_inventory_items_name_check
    check (name = pg_catalog.btrim(name) and pg_catalog.char_length(name) between 1 and 180),
  constraint organization_inventory_items_description_check
    check (description = pg_catalog.btrim(description) and pg_catalog.char_length(description) between 1 and 4000),
  constraint organization_inventory_items_visibility_check
    check (visibility in ('private', 'protected', 'public')),
  constraint organization_inventory_items_details_check
    check (pg_catalog.jsonb_typeof(details) = 'object')
);
comment on table public.organization_inventory_items is
  'Organization inventory records. Name and description are the only required business fields; category-specific details are optional JSON data. Visibility is private, protected or public.';
comment on column public.organization_inventory_items.details is
  'Optional category-specific attributes. Empty object means no additional details have been supplied.';
create index organization_inventory_items_listing_idx
  on public.organization_inventory_items(organization_id, inventory_category, visibility, name);
create trigger organization_inventory_items_set_updated_at
before update on public.organization_inventory_items
for each row execute function app_private.set_updated_at();

create table public.organization_inventory_responsibility_permissions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  responsibility_id uuid not null references public.organization_functional_responsibilities(id) on delete restrict,
  inventory_category text not null,
  permission_level text not null,
  granted_by_account_id uuid not null references public.user_accounts(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_inventory_responsibility_permissions_category_check
    check (inventory_category in ('archery_equipment', 'workshop_equipment', 'targets_supports')),
  constraint organization_inventory_responsibility_permissions_level_check
    check (permission_level in ('read', 'edit', 'read_edit')),
  constraint organization_inventory_responsibility_permissions_unique
    unique (responsibility_id, inventory_category)
);
comment on table public.organization_inventory_responsibility_permissions is
  'Inventory permissions granted to functional responsibilities, not to individual accounts. read, edit and read_edit are distinct grants.';
create index organization_inventory_permissions_org_idx
  on public.organization_inventory_responsibility_permissions(organization_id, inventory_category);

create function app_private.has_organization_inventory_permission(
  p_organization_id uuid,
  p_inventory_category text,
  p_permission text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and p_permission in ('read', 'edit')
    and p_inventory_category in ('archery_equipment', 'workshop_equipment', 'targets_supports')
    and (
      app_private.organization_actor_has_presidential_authority(p_organization_id)
      or (
        p_permission = 'read'
        and app_private.has_secretary_membership_admin_authority(p_organization_id, auth.uid())
      )
      or exists (
        select 1
        from public.organization_functional_responsibility_assignments a
        join public.organization_functional_responsibilities r
          on r.id = a.responsibility_id
         and r.organization_id = a.organization_id
         and r.status = 'active'
        join public.organization_inventory_responsibility_permissions p
          on p.responsibility_id = r.id
         and p.organization_id = a.organization_id
         and p.inventory_category = p_inventory_category
        join public.organization_memberships m
          on m.organization_id = a.organization_id
         and m.account_id = a.account_id
         and m.status = 'active'
         and m.joined_on <= current_date
        join public.user_accounts u on u.id = m.account_id and u.status = 'active'
        where a.organization_id = p_organization_id
          and a.account_id = auth.uid()
          and a.ended_on is null
          and a.assigned_on <= current_date
          and (
            (p_permission = 'read' and p.permission_level in ('read', 'read_edit'))
            or (p_permission = 'edit' and p.permission_level in ('edit', 'read_edit'))
          )
      )
    );
$$;
revoke all on function app_private.has_organization_inventory_permission(uuid,text,text)
  from public, anon, authenticated, service_role;

alter table public.organization_functional_responsibilities enable row level security;
alter table public.organization_functional_responsibilities force row level security;
alter table public.organization_functional_responsibility_assignments enable row level security;
alter table public.organization_functional_responsibility_assignments force row level security;
alter table public.organization_inventory_items enable row level security;
alter table public.organization_inventory_items force row level security;
alter table public.organization_inventory_responsibility_permissions enable row level security;
alter table public.organization_inventory_responsibility_permissions force row level security;
revoke all on table public.organization_functional_responsibilities,
  public.organization_functional_responsibility_assignments,
  public.organization_inventory_items,
  public.organization_inventory_responsibility_permissions
  from public, anon, authenticated, service_role;
grant select, insert, update, delete on table public.organization_functional_responsibilities,
  public.organization_functional_responsibility_assignments,
  public.organization_inventory_items,
  public.organization_inventory_responsibility_permissions to service_role;
commit;
