-- Archery Manager V2
-- Enforce the organization-scoped access grant at every central authorization
-- boundary. Membership and personal-account state remain independent.
begin;

-- A founder must never be locked out of the draft they just created. New
-- ordinary memberships still require an explicit access grant from an
-- authorized organization administrator.
create function app_private.grant_founder_organization_space_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_founder boolean;
  v_grant_id uuid;
begin
  select o.created_by_account_id = new.account_id
      and o.verification_status = 'draft'
    into v_is_founder
  from public.organizations o
  where o.id = new.organization_id;

  if coalesce(v_is_founder,false) and new.status='active'
     and new.joined_on<=current_date then
    insert into public.organization_member_access_grants(
      organization_id,membership_id,account_id,granted_by_account_id
    ) values (
      new.organization_id,new.id,new.account_id,new.created_by_account_id
    )
    on conflict (organization_id,membership_id)
      where status in ('active','suspended') do nothing
    returning id into v_grant_id;

    if v_grant_id is not null then
      insert into public.organization_member_access_events(
        access_grant_id,organization_id,membership_id,account_id,
        event_type,actor_account_id,reason
      ) values (
        v_grant_id,new.organization_id,new.id,new.account_id,
        'access_granted',new.created_by_account_id,
        'Accès initial du fondateur à son espace Organisation'
      );
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.grant_founder_organization_space_access()
  from public,anon,authenticated,service_role;
create trigger organization_memberships_grant_founder_space_access
after insert on public.organization_memberships
for each row execute function app_private.grant_founder_organization_space_access();

-- Backfill only the founding memberships created by the organization creator.
insert into public.organization_member_access_grants(
  organization_id,membership_id,account_id,granted_by_account_id
)
select m.organization_id,m.id,m.account_id,m.created_by_account_id
from public.organization_memberships m
join public.organizations o on o.id=m.organization_id
where m.status='active' and m.joined_on<=current_date
  and o.created_by_account_id=m.account_id
  and o.verification_status='draft'
  and not exists (
    select 1 from public.organization_member_access_grants g
    where g.organization_id=m.organization_id and g.membership_id=m.id
      and g.status in ('active','suspended')
  );

insert into public.organization_member_access_events(
  access_grant_id,organization_id,membership_id,account_id,
  event_type,actor_account_id,reason
)
select g.id,g.organization_id,g.membership_id,g.account_id,
  'access_granted',g.granted_by_account_id,
  'Accès initial du fondateur à son espace Organisation'
from public.organization_member_access_grants g
join public.organizations o on o.id=g.organization_id
where o.created_by_account_id=g.account_id
  and o.verification_status='draft'
  and not exists (
    select 1 from public.organization_member_access_events e
    where e.access_grant_id=g.id and e.event_type='access_granted'
  );

-- Presidential authority now requires effective access as well as an active
-- appointment, membership and personal account.
create or replace function app_private.organization_actor_has_presidential_authority(
  p_organization_id uuid
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and app_private.has_organization_member_space_access(p_organization_id,auth.uid())
    and (
      exists (
        select 1
        from public.user_accounts u
        join public.organization_memberships m
          on m.account_id=u.id and m.organization_id=p_organization_id
         and m.status='active' and m.joined_on<=current_date
        join public.organization_office_assignments p
          on p.organization_id=m.organization_id and p.account_id=m.account_id
         and p.office_code='president' and p.status='active'
         and p.assigned_on<=current_date
        where u.id=auth.uid() and u.status='active'
      )
      or exists (
        select 1
        from public.user_accounts u
        join public.organization_memberships m
          on m.account_id=u.id and m.organization_id=p_organization_id
         and m.status='active' and m.joined_on<=current_date
        join public.organization_office_assignments vp
          on vp.organization_id=m.organization_id and vp.account_id=m.account_id
         and vp.office_code='vice_president' and vp.status='active'
         and vp.assigned_on<=current_date
        join public.organization_presidential_delegations d
          on d.organization_id=vp.organization_id
         and d.vice_president_assignment_id=vp.id
         and d.starts_at<=pg_catalog.statement_timestamp()
         and d.ends_at is null
        where u.id=auth.uid() and u.status='active'
      )
    );
$$;
revoke all on function app_private.organization_actor_has_presidential_authority(uuid)
  from public,anon,authenticated,service_role;

-- Secretary and activated Secretary Adjunct read/administration scope is also
-- unavailable whenever their own Organization access is suspended or revoked.
create or replace function app_private.has_secretary_membership_admin_authority(
  p_organization_id uuid,p_actor uuid
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select p_actor is not null
    and app_private.has_organization_member_space_access(p_organization_id,p_actor)
    and (
      exists (
        select 1
        from public.organization_memberships m
        join public.organization_office_assignments secretary
          on secretary.organization_id=m.organization_id
         and secretary.office_code='secretary' and secretary.status='active'
        join public.organization_adjunct_delegations d
          on d.organization_id=m.organization_id
         and d.titular_assignment_id=secretary.id
         and d.adjunct_account_id=m.account_id and d.status='active'
        join public.organization_adjunct_activations activation
          on activation.delegation_id=d.id
         and activation.starts_at<=pg_catalog.clock_timestamp()
         and (activation.ends_at is null or activation.ends_at>pg_catalog.clock_timestamp())
        join public.organizations org
          on org.id=m.organization_id and org.verification_status='verified'
        join public.user_accounts actor
          on actor.id=m.account_id and actor.status='active'
        where m.organization_id=p_organization_id and m.account_id=p_actor
          and m.status='active' and m.joined_on<=current_date
      )
      or exists (
        select 1
        from public.organization_memberships m
        join public.organization_office_assignments secretary
          on secretary.organization_id=m.organization_id
         and secretary.account_id=m.account_id
         and secretary.office_code='secretary' and secretary.status='active'
        join public.organizations org
          on org.id=m.organization_id and org.verification_status='verified'
        join public.user_accounts actor
          on actor.id=m.account_id and actor.status='active'
        where m.organization_id=p_organization_id and m.account_id=p_actor
          and m.status='active' and m.joined_on<=current_date
      )
    );
$$;
revoke all on function app_private.has_secretary_membership_admin_authority(uuid,uuid)
  from public,anon,authenticated,service_role;

-- IT access-administration authorization is valid only while the IT Manager
-- has an active space grant as well as the exact active assignment.
create or replace function app_private.organization_it_manager_has_access_administration_authorization(
  p_organization_id uuid
)
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and app_private.has_organization_member_space_access(p_organization_id,auth.uid())
    and exists (
      select 1
      from public.organization_it_access_administration_authorizations access_grant
      join public.organization_office_assignments it
        on it.id=access_grant.it_manager_assignment_id
       and it.organization_id=access_grant.organization_id
       and it.account_id=access_grant.it_manager_account_id
       and it.office_code='it_manager' and it.status='active'
       and it.assigned_on<=current_date
      join public.organization_memberships membership
        on membership.organization_id=it.organization_id
       and membership.account_id=it.account_id
       and membership.status='active' and membership.joined_on<=current_date
      join public.user_accounts account
        on account.id=it.account_id and account.status='active'
      where access_grant.organization_id=p_organization_id
        and access_grant.status='active'
        and access_grant.it_manager_account_id=auth.uid()
    );
$$;
revoke all on function app_private.organization_it_manager_has_access_administration_authorization(uuid)
  from public,anon,authenticated,service_role;

create or replace function app_private.has_organization_technical_permission(
  p_organization_id uuid,p_permission_code text
)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null or p_organization_id is null
    or p_permission_code not in ('view','operate','configure','manage_access') then
    return false;
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id,v_actor) then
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
revoke all on function app_private.has_organization_technical_permission(uuid,text)
  from public,anon,authenticated,service_role;

create or replace function app_private.has_organization_financial_permission(
  p_organization_id uuid,p_permission_code text
)
returns boolean
language plpgsql stable security definer
set search_path = ''
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null or p_organization_id is null
    or p_permission_code not in ('view','manage','collect','pay') then
    return false;
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id,v_actor) then
    return false;
  end if;
  if app_private.organization_actor_has_presidential_authority(p_organization_id) then
    return true;
  end if;

  if p_permission_code in ('view','manage') and exists (
    select 1
    from public.organization_memberships m
    join public.user_accounts u on u.id=m.account_id and u.status='active'
    join public.organization_adjunct_delegations d
      on d.organization_id=m.organization_id and d.adjunct_account_id=m.account_id
     and d.status='active'
    join public.organization_office_assignments titular
      on titular.id=d.titular_assignment_id and titular.organization_id=d.organization_id
     and titular.office_code='treasurer' and titular.status='active'
     and titular.assigned_on<=current_date
    join public.organization_adjunct_activations activation
      on activation.delegation_id=d.id
     and activation.starts_at<=pg_catalog.statement_timestamp() and activation.ends_at is null
    where m.organization_id=p_organization_id and m.account_id=v_actor
      and m.status='active' and m.joined_on<=current_date
  ) then return true; end if;

  if p_permission_code='view' and (
    exists (
      select 1 from public.organization_memberships m
      join public.user_accounts u on u.id=m.account_id and u.status='active'
      join public.organization_office_assignments secretary
        on secretary.organization_id=m.organization_id and secretary.account_id=m.account_id
       and secretary.office_code='secretary' and secretary.status='active'
       and secretary.assigned_on<=current_date
      where m.organization_id=p_organization_id and m.account_id=v_actor
        and m.status='active' and m.joined_on<=current_date
    )
    or exists (
      select 1 from public.organization_memberships m
      join public.user_accounts u on u.id=m.account_id and u.status='active'
      join public.organization_adjunct_delegations d
        on d.organization_id=m.organization_id and d.adjunct_account_id=m.account_id
       and d.status='active'
      join public.organization_office_assignments titular
        on titular.id=d.titular_assignment_id and titular.organization_id=d.organization_id
       and titular.office_code='secretary' and titular.status='active'
       and titular.assigned_on<=current_date
      join public.organization_adjunct_activations activation
        on activation.delegation_id=d.id
       and activation.starts_at<=pg_catalog.statement_timestamp() and activation.ends_at is null
      where m.organization_id=p_organization_id and m.account_id=v_actor
        and m.status='active' and m.joined_on<=current_date
    )
  ) then return true; end if;

  return p_permission_code in ('view','manage','collect','pay') and exists (
    select 1 from public.organization_memberships m
    join public.user_accounts u on u.id=m.account_id and u.status='active'
    join public.organization_office_assignments treasurer
      on treasurer.organization_id=m.organization_id and treasurer.account_id=m.account_id
     and treasurer.office_code='treasurer' and treasurer.status='active'
     and treasurer.assigned_on<=current_date
    where m.organization_id=p_organization_id and m.account_id=v_actor
      and m.status='active' and m.joined_on<=current_date
  );
end;
$$;
revoke all on function app_private.has_organization_financial_permission(uuid,text)
  from public,anon,authenticated,service_role;

-- The personal organization picker must not list spaces whose access is
-- suspended/revoked, even if membership and office history remain active.
create or replace function public.get_my_organizations()
returns table (
  organization_id uuid,display_name text,legal_name text,
  verification_status text,responsibilities text[],is_provisional boolean
)
language sql stable security definer
set search_path = ''
as $$
  select o.id,o.display_name,o.legal_name,o.verification_status,
    pg_catalog.array_agg(distinct a.office_code order by a.office_code),
    o.verification_status<>'verified'
  from public.organizations o
  join public.organization_memberships m
    on m.organization_id=o.id and m.account_id=auth.uid()
   and m.status='active' and m.joined_on<=current_date
  join public.organization_member_access_grants g
    on g.organization_id=o.id and g.membership_id=m.id
   and g.account_id=m.account_id and g.status='active'
  join public.organization_office_assignments a
    on a.organization_id=o.id and a.account_id=auth.uid()
   and a.status='active' and a.assigned_on<=current_date
  join public.user_accounts u on u.id=auth.uid() and u.status='active'
  group by o.id,o.display_name,o.legal_name,o.verification_status,o.created_at
  order by o.created_at desc;
$$;
revoke all on function public.get_my_organizations() from public,anon,authenticated,service_role;
grant execute on function public.get_my_organizations() to authenticated;

-- The board-change participant read is also access-scoped; the original
-- implementation remains private and retains its independent-reporter rules.
create or replace function public.get_organization_board_change_cycle(
  p_organization_id uuid
)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not app_private.has_organization_member_space_access(p_organization_id,v_actor) then
    raise exception 'An active Organization space access is required' using errcode='42501';
  end if;
  return app_private.get_organization_board_change_cycle_unfiltered(p_organization_id);
end;
$$;
revoke all on function public.get_organization_board_change_cycle(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_board_change_cycle(uuid) to authenticated;

comment on function app_private.has_organization_member_space_access(uuid,uuid) is
  'Canonical effective-access predicate. All Organization space RPCs and role predicates must require an active grant linked to the active membership and active personal account. Founding draft creators receive an initial grant automatically; subsequent memberships require explicit authorization.';
comment on function public.get_my_organizations() is
  'Returns only Organization spaces for which the caller has an active membership, active personal account, active application responsibility and active organization-scoped access grant.';

commit;
