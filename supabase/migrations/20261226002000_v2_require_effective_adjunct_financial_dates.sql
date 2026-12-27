-- Archery Manager V2
-- Temporary Treasurer/Secretary Adjunct financial read and management
-- permissions begin only on or after the delegation's effective date.
begin;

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
     and d.assigned_on<=current_date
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
     and d.assigned_on<=current_date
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

comment on function app_private.has_organization_financial_permission(uuid,text) is
  'Financial permission predicate. Adjunct permissions require active membership, effective titular appointment, effective adjunct delegation and active temporary activation; all checks are scoped to one Organization.';

commit;
