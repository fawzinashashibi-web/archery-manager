-- Archery Manager V2
-- A verified organization must continuously retain an active Vice-President
-- application responsibility. Drafts remain creatable before the appointment;
-- verification is the gate that makes the governance team operational.

begin;

create function app_private.assert_verified_organization_has_active_vice_president(
  p_organization_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1
    from public.organizations o
    where o.id = p_organization_id
      and o.verification_status = 'verified'
  )
  and not exists (
    select 1
    from public.organization_office_assignments vp
    join public.organization_memberships m
      on m.organization_id = vp.organization_id
     and m.account_id = vp.account_id
     and m.status = 'active'
     and m.joined_on <= current_date
    join public.user_accounts u
      on u.id = vp.account_id
     and u.status = 'active'
    where vp.organization_id = p_organization_id
      and vp.office_code = 'vice_president'
      and vp.status = 'active'
      and vp.assigned_on <= current_date
  ) then
    raise exception 'A verified organization must have an active Vice-President application responsibility'
      using errcode = '23514';
  end if;
end;
$$;

revoke all on function app_private.assert_verified_organization_has_active_vice_president(uuid)
  from public, anon, authenticated, service_role;

create function app_private.enforce_verified_organization_vice_president()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
begin
  if tg_table_name = 'organizations' then
    perform app_private.assert_verified_organization_has_active_vice_president(new.id);

  elsif tg_table_name = 'organization_office_assignments' then
    perform app_private.assert_verified_organization_has_active_vice_president(new.organization_id);
    if tg_op = 'UPDATE' and old.organization_id is distinct from new.organization_id then
      perform app_private.assert_verified_organization_has_active_vice_president(old.organization_id);
    end if;

  elsif tg_table_name = 'organization_memberships' then
    perform app_private.assert_verified_organization_has_active_vice_president(new.organization_id);
    if tg_op = 'UPDATE' and old.organization_id is distinct from new.organization_id then
      perform app_private.assert_verified_organization_has_active_vice_president(old.organization_id);
    end if;

  elsif tg_table_name = 'user_accounts' then
    for v_organization_id in
      select distinct a.organization_id
      from public.organization_office_assignments a
      where a.account_id = new.id
        and a.office_code = 'vice_president'
    loop
      perform app_private.assert_verified_organization_has_active_vice_president(v_organization_id);
    end loop;
  end if;

  return null;
end;
$$;

revoke all on function app_private.enforce_verified_organization_vice_president()
  from public, anon, authenticated, service_role;

-- Deferred checks allow the President's reassignment RPC to end the previous
-- appointment and create its replacement in one transaction. At commit, the
-- verified organization must still have exactly one active Vice-President.
create constraint trigger organizations_require_active_vice_president
after insert or update on public.organizations
deferrable initially deferred
for each row execute function app_private.enforce_verified_organization_vice_president();

create constraint trigger office_assignments_require_active_vice_president
after insert or update on public.organization_office_assignments
deferrable initially deferred
for each row execute function app_private.enforce_verified_organization_vice_president();

create constraint trigger memberships_require_active_vice_president
after update on public.organization_memberships
deferrable initially deferred
for each row execute function app_private.enforce_verified_organization_vice_president();

create constraint trigger user_accounts_require_active_vice_president
after update on public.user_accounts
deferrable initially deferred
for each row execute function app_private.enforce_verified_organization_vice_president();

comment on function app_private.assert_verified_organization_has_active_vice_president(uuid) is
  'Requires every verified organization to retain an active Vice-President application responsibility held by an active member with an active account. Draft organizations are not blocked.';
comment on function app_private.enforce_verified_organization_vice_president() is
  'Deferred integrity guard for verified-organization Vice-President continuity across verification, assignment, membership and account lifecycle changes.';

commit;
