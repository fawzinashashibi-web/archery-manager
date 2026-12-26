-- Organization-scoped access grants, separate from membership and personal accounts.
begin;

create table public.organization_member_access_grants (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  membership_id uuid not null references public.organization_memberships(id) on delete restrict,
  account_id uuid not null references public.user_accounts(id) on delete restrict,
  status text not null default 'active',
  granted_by_account_id uuid not null references public.user_accounts(id) on delete restrict,
  granted_at timestamptz not null default pg_catalog.clock_timestamp(),
  suspended_at timestamptz,
  suspended_by_account_id uuid references public.user_accounts(id) on delete restrict,
  suspension_reason text,
  revoked_at timestamptz,
  revoked_by_account_id uuid references public.user_accounts(id) on delete restrict,
  revocation_reason text,
  constraint organization_member_access_grants_status_check
    check (status in ('active','suspended','revoked')),
  constraint organization_member_access_grants_lifecycle_check check (
    (status='active' and suspended_at is null and suspended_by_account_id is null
      and suspension_reason is null and revoked_at is null and revoked_by_account_id is null
      and revocation_reason is null)
    or
    (status='suspended' and suspended_at is not null and suspended_by_account_id is not null
      and pg_catalog.char_length(pg_catalog.btrim(suspension_reason)) between 3 and 500
      and revoked_at is null and revoked_by_account_id is null and revocation_reason is null)
    or
    (status='revoked' and revoked_at is not null and revoked_by_account_id is not null
      and pg_catalog.char_length(pg_catalog.btrim(revocation_reason)) between 3 and 500)
  )
);

create unique index organization_member_access_one_current_grant_idx
  on public.organization_member_access_grants(organization_id,membership_id)
  where status in ('active','suspended');
create index organization_member_access_account_idx
  on public.organization_member_access_grants(organization_id,account_id,granted_at desc);

create table public.organization_member_access_events (
  id bigint generated always as identity primary key,
  access_grant_id uuid not null references public.organization_member_access_grants(id) on delete restrict,
  organization_id uuid not null references public.organizations(id) on delete restrict,
  membership_id uuid not null references public.organization_memberships(id) on delete restrict,
  account_id uuid not null references public.user_accounts(id) on delete restrict,
  event_type text not null check (event_type in ('access_granted','access_suspended','access_reactivated','access_revoked')),
  actor_account_id uuid references public.user_accounts(id) on delete set null,
  reason text not null check (pg_catalog.char_length(pg_catalog.btrim(reason)) between 3 and 500),
  recorded_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index organization_member_access_events_grant_idx
  on public.organization_member_access_events(access_grant_id,recorded_at);

create function app_private.validate_organization_member_access_grant()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='INSERT' then
    if new.status <> 'active' or not exists (
      select 1 from public.organization_memberships m
      join public.user_accounts u on u.id=m.account_id and u.status='active'
      where m.id=new.membership_id and m.organization_id=new.organization_id
        and m.account_id=new.account_id and m.status='active' and m.joined_on<=current_date
    ) then
      raise exception 'An access grant must target an active membership and personal account in this Organization'
        using errcode='23514';
    end if;
    return new;
  end if;
  if old.status not in ('active','suspended')
    or new.id is distinct from old.id
    or new.organization_id is distinct from old.organization_id
    or new.membership_id is distinct from old.membership_id
    or new.account_id is distinct from old.account_id
    or new.granted_by_account_id is distinct from old.granted_by_account_id
    or new.granted_at is distinct from old.granted_at
    or not (
      (old.status='active' and new.status in ('suspended','revoked'))
      or (old.status='suspended' and new.status in ('active','revoked'))
    ) then
    raise exception 'Access grant history is immutable except for one valid state transition'
      using errcode='55000';
  end if;
  return new;
end;
$$;

create function app_private.prevent_organization_member_access_event_mutation()
returns trigger language plpgsql set search_path = '' as $$
begin
  raise exception 'Organization member access events are append-only' using errcode='55000';
end;
$$;
revoke all on function app_private.validate_organization_member_access_grant() from public,anon,authenticated,service_role;
revoke all on function app_private.prevent_organization_member_access_event_mutation() from public,anon,authenticated,service_role;
create trigger organization_member_access_grants_validate
before insert or update on public.organization_member_access_grants
for each row execute function app_private.validate_organization_member_access_grant();
create trigger organization_member_access_events_immutable
before update or delete on public.organization_member_access_events
for each row execute function app_private.prevent_organization_member_access_event_mutation();
create trigger organization_member_access_events_no_truncate
before truncate on public.organization_member_access_events
for each statement execute function app_private.prevent_organization_member_access_event_mutation();

alter table public.organization_member_access_grants enable row level security;
alter table public.organization_member_access_grants force row level security;
alter table public.organization_member_access_events enable row level security;
alter table public.organization_member_access_events force row level security;
revoke all on public.organization_member_access_grants,public.organization_member_access_events from public,anon,authenticated,service_role;
revoke all on sequence public.organization_member_access_events_id_seq from public,anon,authenticated,service_role;

create function app_private.has_organization_member_space_access(p_organization_id uuid,p_account_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organization_member_access_grants g
    join public.organization_memberships m on m.id=g.membership_id
      and m.organization_id=g.organization_id and m.account_id=g.account_id
      and m.status='active' and m.joined_on<=current_date
    join public.user_accounts u on u.id=g.account_id and u.status='active'
    where g.organization_id=p_organization_id and g.account_id=p_account_id and g.status='active'
  );
$$;
revoke all on function app_private.has_organization_member_space_access(uuid,uuid) from public,anon,authenticated,service_role;

create function public.get_organization_member_access_admin_list(p_organization_id uuid)
returns table(membership_id uuid,account_id uuid,member_email text,joined_on date,access_grant_id uuid,access_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not app_private.has_organization_technical_permission(p_organization_id,'manage_access') then
    raise exception 'Not authorized to manage member access in this Organization' using errcode='42501';
  end if;
  return query
    select m.id,m.account_id,au.email::text,m.joined_on,g.id,g.status
    from public.organization_memberships m
    join public.user_accounts u on u.id=m.account_id and u.status='active'
    join auth.users au on au.id=m.account_id
    left join public.organization_member_access_grants g
      on g.membership_id=m.id and g.organization_id=m.organization_id and g.status in ('active','suspended')
    where m.organization_id=p_organization_id and m.status='active' and m.joined_on<=current_date
    order by m.joined_on,au.email;
end;
$$;

create function public.manage_organization_member_access(
  p_organization_id uuid,p_membership_id uuid,p_action text,p_reason text
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := auth.uid();
  v_reason text := pg_catalog.btrim(p_reason);
  v_membership public.organization_memberships%rowtype;
  v_grant public.organization_member_access_grants%rowtype;
  v_grant_id uuid;
  v_event text;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_action is null or p_action not in ('grant','suspend','reactivate','revoke')
    or v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'A supported access action and a reason of 3 to 500 characters are required' using errcode='22023';
  end if;
  perform 1 from public.organizations where id=p_organization_id for update;
  if not found then raise exception 'Organization not found' using errcode='P0002'; end if;
  if not app_private.has_organization_technical_permission(p_organization_id,'manage_access') then
    raise exception 'Not authorized to manage member access in this Organization' using errcode='42501';
  end if;
  select * into v_membership from public.organization_memberships
  where id=p_membership_id and organization_id=p_organization_id
    and status='active' and joined_on<=current_date for update;
  if not found then raise exception 'Active membership not found' using errcode='P0002'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_membership.account_id and u.status='active') then
    raise exception 'Personal account is not active' using errcode='23514';
  end if;

  select * into v_grant from public.organization_member_access_grants
  where organization_id=p_organization_id and membership_id=p_membership_id
    and status in ('active','suspended') for update;

  if p_action='grant' then
    if found then raise exception 'An active or suspended access record already exists; use its dedicated transition' using errcode='23505'; end if;
    insert into public.organization_member_access_grants(
      organization_id,membership_id,account_id,granted_by_account_id
    ) values(p_organization_id,p_membership_id,v_membership.account_id,v_actor)
    returning id into v_grant_id;
    v_event := 'access_granted';
  elsif p_action='suspend' then
    if not found or v_grant.status<>'active' then raise exception 'Only an active access can be suspended' using errcode='22023'; end if;
    update public.organization_member_access_grants set status='suspended',
      suspended_at=pg_catalog.clock_timestamp(),suspended_by_account_id=v_actor,suspension_reason=v_reason
    where id=v_grant.id returning id into v_grant_id;
    v_event := 'access_suspended';
  elsif p_action='reactivate' then
    if not found or v_grant.status<>'suspended' then raise exception 'Only a suspended access can be reactivated' using errcode='22023'; end if;
    update public.organization_member_access_grants set status='active',
      suspended_at=null,suspended_by_account_id=null,suspension_reason=null
    where id=v_grant.id returning id into v_grant_id;
    v_event := 'access_reactivated';
  else
    if not found then raise exception 'No active or suspended access exists to revoke' using errcode='22023'; end if;
    update public.organization_member_access_grants set status='revoked',
      revoked_at=pg_catalog.clock_timestamp(),revoked_by_account_id=v_actor,revocation_reason=v_reason
    where id=v_grant.id returning id into v_grant_id;
    v_event := 'access_revoked';
  end if;

  insert into public.organization_member_access_events(
    access_grant_id,organization_id,membership_id,account_id,event_type,actor_account_id,reason
  ) values(v_grant_id,p_organization_id,p_membership_id,v_membership.account_id,v_event,v_actor,v_reason);

  perform app_private.write_audit_event(v_actor,'organization.member_access.'||p_action,
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('membership_id',p_membership_id,'access_grant_id',v_grant_id,'reason',v_reason),null);
  return v_grant_id;
end;
$$;

revoke all on function public.get_organization_member_access_admin_list(uuid) from public,anon,authenticated,service_role;
revoke all on function public.manage_organization_member_access(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_member_access_admin_list(uuid) to authenticated;
grant execute on function public.manage_organization_member_access(uuid,uuid,text,text) to authenticated;

comment on table public.organization_member_access_grants is
  'Organization-scoped access lifecycle for an existing active member. It is separate from membership status and personal account status. Revoked grants are terminal; a later grant creates a new history row.';
comment on function app_private.has_organization_member_space_access(uuid,uuid) is
  'Canonical effective-access predicate: true only for an active access grant linked to a current active membership and active personal account. Integrate into each Organization data RPC before enabling operational suspension.';
comment on function public.manage_organization_member_access(uuid,uuid,text,text) is
  'President/delegated Vice-President or explicitly authorized IT Manager may grant, suspend, reactivate or revoke access only for an active member in this Organization; all changes are reasoned and audited.';

commit;
