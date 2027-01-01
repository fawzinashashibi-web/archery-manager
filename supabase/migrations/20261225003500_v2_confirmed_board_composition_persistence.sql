-- Archery Manager V2
-- A double-confirmed board report becomes the canonical statutory composition.
-- Application responsibility assignments remain a separate governance layer.
begin;

alter table public.organization_board_change_cycles
  add constraint organization_board_change_cycles_confirmed_composition_domain_check
  check (
    status <> 'confirmed'
    or app_private.is_valid_statutory_board_composition(confirmed_board_composition)
  );

create function app_private.validate_confirmed_statutory_board_holders()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_holder jsonb;
  v_holder_id uuid;
begin
  if old.status <> 'awaiting_confirmation' or new.status <> 'confirmed' then
    return new;
  end if;

  for v_holder in
    select item.value->'holderAccountId'
    from pg_catalog.jsonb_array_elements(new.confirmed_board_composition->'offices') as item(value)
  loop
    if v_holder <> 'null'::jsonb then
      v_holder_id := (v_holder #>> '{}')::uuid;
      if not exists (
        select 1
        from public.organization_memberships m
        join public.user_accounts u on u.id = m.account_id
        where m.organization_id = new.organization_id
          and m.account_id = v_holder_id
          and m.status = 'active'
          and m.joined_on <= current_date
          and u.status = 'active'
      ) then
        raise exception 'Every confirmed statutory office holder must be an active organization member'
          using errcode = '23514';
      end if;
    end if;
  end loop;

  return new;
end;
$$;

revoke all on function app_private.validate_confirmed_statutory_board_holders()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_validate_statutory_holders
before update of status on public.organization_board_change_cycles
for each row execute function app_private.validate_confirmed_statutory_board_holders();

create function app_private.persist_confirmed_statutory_board_composition()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_version integer;
  v_next_version integer;
begin
  if old.status <> 'awaiting_confirmation' or new.status <> 'confirmed' then
    return new;
  end if;

  perform 1 from public.organizations
  where id = new.organization_id
  for update;

  select version into v_version
  from public.organization_statutory_board_compositions
  where organization_id = new.organization_id
  for update;

  v_next_version := coalesce(v_version, 0) + 1;

  insert into public.organization_statutory_board_compositions (
    organization_id, composition, version, updated_by_account_id
  ) values (
    new.organization_id,
    new.confirmed_board_composition,
    v_next_version,
    new.confirmed_president_account_id
  )
  on conflict (organization_id) do update set
    composition = excluded.composition,
    version = excluded.version,
    updated_by_account_id = excluded.updated_by_account_id,
    updated_at = pg_catalog.clock_timestamp();

  insert into public.organization_statutory_board_composition_history (
    organization_id, version, composition, changed_by_account_id
  ) values (
    new.organization_id,
    v_next_version,
    new.confirmed_board_composition,
    new.confirmed_president_account_id
  );

  perform app_private.write_audit_event(
    new.confirmed_president_account_id,
    'organization.statutory_board_composition.confirmed',
    'organization',
    new.organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'version', v_next_version,
      'board_change_cycle_id', new.id,
      'confirmation', 'two_independent_reports'
    ),
    null
  );

  return new;
end;
$$;

revoke all on function app_private.persist_confirmed_statutory_board_composition()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_persist_statutory_composition
after update of status on public.organization_board_change_cycles
for each row
when (old.status = 'awaiting_confirmation' and new.status = 'confirmed')
execute function app_private.persist_confirmed_statutory_board_composition();

comment on trigger organization_board_change_cycles_persist_statutory_composition
  on public.organization_board_change_cycles is
  'After two matching independent declarations, atomically replaces the canonical statutory composition, appends history and writes an audit event. It does not change Archery Manager application responsibility assignments.';

commit;
