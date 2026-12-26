-- Archery Manager V2
-- Explicit, auditable President-controlled authorization for an Organization's
-- IT Manager to administer that Organization's application access.
-- This migration grants no account or membership mutation RPC by itself.
begin;

create table public.organization_it_access_administration_authorizations (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  it_manager_assignment_id uuid not null references public.organization_office_assignments(id) on delete restrict,
  it_manager_account_id uuid not null references public.user_accounts(id) on delete restrict,
  authorized_by_account_id uuid not null references public.user_accounts(id) on delete restrict,
  authorized_at timestamptz not null default pg_catalog.clock_timestamp(),
  status text not null default 'active',
  ended_at timestamptz,
  ended_by_account_id uuid references public.user_accounts(id) on delete restrict,
  end_reason text,
  constraint organization_it_access_admin_authorizations_status_check
    check (status in ('active','ended')),
  constraint organization_it_access_admin_authorizations_lifecycle_check
    check (
      (status='active' and ended_at is null and ended_by_account_id is null and end_reason is null)
      or
      (status='ended' and ended_at is not null and ended_by_account_id is not null
       and end_reason is not null and pg_catalog.char_length(pg_catalog.btrim(end_reason)) between 3 and 500)
    )
);

create unique index organization_it_access_admin_one_active_authorization_idx
  on public.organization_it_access_administration_authorizations(organization_id)
  where status='active';

create index organization_it_access_admin_authorization_history_idx
  on public.organization_it_access_administration_authorizations(organization_id, authorized_at desc);

comment on table public.organization_it_access_administration_authorizations is
  'Append-only authorization history: the active President or currently delegated Vice-President may explicitly authorize the current IT Manager to administer access only within this Organization. It does not authorize personal-account closure or access in another entity.';

create function app_private.validate_organization_it_access_administration_authorization()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op='INSERT' then
    if new.status <> 'active' or not exists (
      select 1
      from public.organization_office_assignments a
      join public.organization_memberships m
        on m.organization_id=a.organization_id and m.account_id=a.account_id
       and m.status='active' and m.joined_on<=current_date
      join public.user_accounts u on u.id=a.account_id and u.status='active'
      where a.id=new.it_manager_assignment_id
        and a.organization_id=new.organization_id
        and a.account_id=new.it_manager_account_id
        and a.office_code='it_manager'
        and a.status='active'
        and a.assigned_on<=current_date
    ) then
      raise exception 'Authorization must target the current active IT Manager of this Organization'
        using errcode='23514';
    end if;
    return new;
  end if;

  if old.status <> 'active' or new.status <> 'ended'
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.it_manager_assignment_id is distinct from old.it_manager_assignment_id
    or new.it_manager_account_id is distinct from old.it_manager_account_id
    or new.authorized_by_account_id is distinct from old.authorized_by_account_id
    or new.authorized_at is distinct from old.authorized_at
  then
    raise exception 'An IT access-administration authorization can only be ended once; its history is immutable'
      using errcode='55000';
  end if;
  return new;
end;
$$;

revoke all on function app_private.validate_organization_it_access_administration_authorization()
  from public, anon, authenticated, service_role;

create trigger organization_it_access_admin_authorizations_validate
before insert or update on public.organization_it_access_administration_authorizations
for each row execute function app_private.validate_organization_it_access_administration_authorization();

create function app_private.prevent_organization_it_access_administration_authorization_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'IT access-administration authorization history cannot be deleted'
    using errcode='55000';
end;
$$;

revoke all on function app_private.prevent_organization_it_access_administration_authorization_delete()
  from public, anon, authenticated, service_role;

create trigger organization_it_access_admin_authorizations_reject_delete
before delete on public.organization_it_access_administration_authorizations
for each row execute function app_private.prevent_organization_it_access_administration_authorization_delete();

alter table public.organization_it_access_administration_authorizations enable row level security;
alter table public.organization_it_access_administration_authorizations force row level security;
revoke all on table public.organization_it_access_administration_authorizations
  from public, anon, authenticated, service_role;

create function app_private.organization_it_manager_has_access_administration_authorization(
  p_organization_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.organization_it_access_administration_authorizations authorization
    join public.organization_office_assignments it
      on it.id=authorization.it_manager_assignment_id
     and it.organization_id=authorization.organization_id
     and it.account_id=authorization.it_manager_account_id
     and it.office_code='it_manager'
     and it.status='active'
     and it.assigned_on<=current_date
    join public.organization_memberships membership
      on membership.organization_id=it.organization_id
     and membership.account_id=it.account_id
     and membership.status='active'
     and membership.joined_on<=current_date
    join public.user_accounts account
      on account.id=it.account_id and account.status='active'
    where authorization.organization_id=p_organization_id
      and authorization.status='active'
      and authorization.it_manager_account_id=auth.uid()
  );
$$;

revoke all on function app_private.organization_it_manager_has_access_administration_authorization(uuid)
  from public, anon, authenticated, service_role;

create or replace function app_private.has_organization_technical_permission(
  p_organization_id uuid,
  p_permission_code text
)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
begin
  if v_actor is null or p_organization_id is null
    or p_permission_code not in ('view','operate','configure','manage_access') then
    return false;
  end if;

  if app_private.organization_actor_has_presidential_authority(p_organization_id) then
    return true;
  end if;

  if p_permission_code='manage_access' then
    return app_private.organization_it_manager_has_access_administration_authorization(p_organization_id);
  end if;

  return p_permission_code in ('view','operate','configure') and exists (
    select 1
    from public.organization_memberships m
    join public.user_accounts u on u.id=m.account_id and u.status='active'
    join public.organization_office_assignments it
      on it.organization_id=m.organization_id and it.account_id=m.account_id
     and it.office_code='it_manager' and it.status='active'
     and it.assigned_on<=current_date
    where m.organization_id=p_organization_id and m.account_id=v_actor
      and m.status='active' and m.joined_on<=current_date
  );
end;
$$;

create function public.set_organization_it_access_administration_authorization(
  p_organization_id uuid,
  p_authorized boolean,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := pg_catalog.btrim(p_reason);
  v_it_assignment_id uuid;
  v_it_account_id uuid;
  v_authorization_id uuid;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if p_authorized is null or v_reason is null
    or pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'An authorization decision and a reason of 3 to 500 characters are required'
      using errcode='22023';
  end if;

  perform 1 from public.organizations where id=p_organization_id for update;
  if not found then
    raise exception 'Organization not found' using errcode='P0002';
  end if;
  if not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the active President or the currently delegated Vice-President may authorize or revoke IT access administration'
      using errcode='42501';
  end if;

  if p_authorized then
    select a.id,a.account_id into v_it_assignment_id,v_it_account_id
    from public.organization_office_assignments a
    join public.organization_memberships m
      on m.organization_id=a.organization_id and m.account_id=a.account_id
     and m.status='active' and m.joined_on<=current_date
    join public.user_accounts u on u.id=a.account_id and u.status='active'
    where a.organization_id=p_organization_id
      and a.office_code='it_manager' and a.status='active'
      and a.assigned_on<=current_date
    for update of a;

    if v_it_assignment_id is null then
      raise exception 'An active IT Manager is required before granting access-administration authority'
        using errcode='23514';
    end if;

    select id into v_authorization_id
    from public.organization_it_access_administration_authorizations
    where organization_id=p_organization_id and status='active'
      and it_manager_assignment_id=v_it_assignment_id
    for update;

    if v_authorization_id is not null then
      return v_authorization_id;
    end if;

    update public.organization_it_access_administration_authorizations
    set status='ended', ended_at=pg_catalog.clock_timestamp(),
        ended_by_account_id=v_actor,
        end_reason='Remplacée par une nouvelle autorisation du Responsable informatique'
    where organization_id=p_organization_id and status='active';

    insert into public.organization_it_access_administration_authorizations(
      organization_id,it_manager_assignment_id,it_manager_account_id,authorized_by_account_id
    ) values (
      p_organization_id,v_it_assignment_id,v_it_account_id,v_actor
    ) returning id into v_authorization_id;

    perform app_private.write_audit_event(
      v_actor,'organization.it_access_administration.authorized','organization',
      p_organization_id,'success',
      pg_catalog.jsonb_build_object(
        'authorization_id',v_authorization_id,
        'it_manager_assignment_id',v_it_assignment_id
      ),null
    );
    return v_authorization_id;
  end if;

  update public.organization_it_access_administration_authorizations
  set status='ended', ended_at=pg_catalog.clock_timestamp(),
      ended_by_account_id=v_actor,end_reason=v_reason
  where organization_id=p_organization_id and status='active'
  returning id into v_authorization_id;

  if v_authorization_id is not null then
    perform app_private.write_audit_event(
      v_actor,'organization.it_access_administration.revoked','organization',
      p_organization_id,'success',
      pg_catalog.jsonb_build_object('authorization_id',v_authorization_id,'reason',v_reason),null
    );
  end if;
  return v_authorization_id;
end;
$$;

revoke all on function public.set_organization_it_access_administration_authorization(uuid,boolean,text)
  from public, anon, authenticated, service_role;
grant execute on function public.set_organization_it_access_administration_authorization(uuid,boolean,text)
  to authenticated;

comment on function public.set_organization_it_access_administration_authorization(uuid,boolean,text) is
  'President/delegated Vice-President controlled, reasoned and auditable authorization for the current IT Manager to administer access only within this Organization.';

commit;
