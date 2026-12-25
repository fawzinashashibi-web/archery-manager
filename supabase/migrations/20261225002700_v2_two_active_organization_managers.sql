-- Archery Manager V2
-- Preserve at least two distinct active application managers in every
-- verified organization. Draft organizations may still have only their
-- provisional founder responsibility while being prepared for verification.
--
-- Statutory board composition is deliberately not consulted here. This guard
-- counts only active application access: President, Secretary, Treasurer,
-- IT manager, an activated Vice-President, or an activated adjunct.

begin;

create function app_private.organization_has_two_active_managers(
  p_organization_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with eligible_managers as (
    select a.account_id
    from public.organization_office_assignments a
    join public.organization_memberships m
      on m.organization_id = a.organization_id
     and m.account_id = a.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = a.account_id
     and u.status = 'active'
    where a.organization_id = p_organization_id
      and a.status = 'active'
      and a.assigned_on <= current_date
      and a.office_code in ('president', 'secretary', 'treasurer', 'it_manager')

    union

    select vp.account_id
    from public.organization_presidential_delegations d
    join public.organization_office_assignments vp
      on vp.id = d.vice_president_assignment_id
     and vp.organization_id = d.organization_id
     and vp.office_code = 'vice_president'
     and vp.status = 'active'
     and vp.assigned_on <= current_date
    join public.organization_memberships m
      on m.organization_id = vp.organization_id
     and m.account_id = vp.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = vp.account_id
     and u.status = 'active'
    where d.organization_id = p_organization_id
      and d.starts_at <= pg_catalog.clock_timestamp()
      and d.ends_at is null

    union

    select d.adjunct_account_id
    from public.organization_adjunct_delegations d
    join public.organization_adjunct_activations activation
      on activation.delegation_id = d.id
     and activation.starts_at <= pg_catalog.clock_timestamp()
     and activation.ends_at is null
    join public.organization_office_assignments titular
      on titular.id = d.titular_assignment_id
     and titular.organization_id = d.organization_id
     and titular.status = 'active'
     and titular.assigned_on <= current_date
    join public.organization_memberships m
      on m.organization_id = d.organization_id
     and m.account_id = d.adjunct_account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = d.adjunct_account_id
     and u.status = 'active'
    where d.organization_id = p_organization_id
      and d.status = 'active'
      and d.assigned_on <= current_date
  )
  select pg_catalog.count(distinct account_id) >= 2
  from eligible_managers;
$$;

revoke all on function app_private.organization_has_two_active_managers(uuid)
  from public, anon, authenticated, service_role;

create function app_private.assert_two_active_organization_managers(
  p_organization_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_verification_status text;
begin
  select o.verification_status
    into v_verification_status
  from public.organizations o
  where o.id = p_organization_id
  for update;

  if not found or v_verification_status <> 'verified' then
    return;
  end if;

  if not app_private.organization_has_two_active_managers(p_organization_id) then
    raise exception 'A verified organization must retain at least two distinct active application managers'
      using errcode = '23514';
  end if;
end;
$$;

revoke all on function app_private.assert_two_active_organization_managers(uuid)
  from public, anon, authenticated, service_role;

create function app_private.enforce_two_active_organization_managers()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_ids uuid[];
  v_organization_id uuid;
begin
  if tg_table_name = 'organizations' then
    v_organization_ids := array[new.id];

  elsif tg_table_name = 'user_accounts' then
    select pg_catalog.array_agg(distinct m.organization_id order by m.organization_id)
      into v_organization_ids
    from public.organization_memberships m
    where m.account_id = new.id
      and m.status = 'active';

  elsif tg_table_name = 'organization_adjunct_activations' then
    select pg_catalog.array_agg(distinct d.organization_id)
      into v_organization_ids
    from public.organization_adjunct_delegations d
    where d.id = new.delegation_id;

  else
    v_organization_ids := array[new.organization_id];
  end if;

  foreach v_organization_id in array coalesce(v_organization_ids, array[]::uuid[])
  loop
    perform app_private.assert_two_active_organization_managers(v_organization_id);
  end loop;

  return null;
end;
$$;

revoke all on function app_private.enforce_two_active_organization_managers()
  from public, anon, authenticated, service_role;

-- Verification cannot complete with only the provisional founder.
create constraint trigger organizations_require_two_active_managers
after insert or update on public.organizations
deferrable initially deferred
for each row
when (new.verification_status = 'verified')
execute function app_private.enforce_two_active_organization_managers();

-- Changes to membership, responsibility, adjunct activation or VP delegation
-- are checked at transaction end, allowing a replacement to be appointed in
-- the same transaction without a temporary false failure.
create constraint trigger memberships_preserve_two_active_managers
after insert or update on public.organization_memberships
deferrable initially deferred
for each row execute function app_private.enforce_two_active_organization_managers();

create constraint trigger office_assignments_preserve_two_active_managers
after insert or update on public.organization_office_assignments
deferrable initially deferred
for each row execute function app_private.enforce_two_active_organization_managers();

create constraint trigger adjunct_delegations_preserve_two_active_managers
after insert or update on public.organization_adjunct_delegations
deferrable initially deferred
for each row execute function app_private.enforce_two_active_organization_managers();

create constraint trigger adjunct_activations_preserve_two_active_managers
after insert or update on public.organization_adjunct_activations
deferrable initially deferred
for each row execute function app_private.enforce_two_active_organization_managers();

create constraint trigger presidential_delegations_preserve_two_active_managers
after insert or update on public.organization_presidential_delegations
deferrable initially deferred
for each row execute function app_private.enforce_two_active_organization_managers();

-- Suspending, closing, or requesting closure of an account removes its active
-- management access from the count. The account may not leave a verified
-- organization below the minimum.
create constraint trigger account_status_preserves_two_active_managers
after update of status on public.user_accounts
deferrable initially deferred
for each row
when (old.status is distinct from new.status)
execute function app_private.enforce_two_active_organization_managers();

comment on function app_private.organization_has_two_active_managers(uuid) is
  'Counts distinct active people with application management access in a verified organization. Statutory board composition is not used. Direct President, Secretary, Treasurer and IT manager responsibilities count; Vice-President and adjunct access count only while their explicit temporary activation is effective.';

commit;
