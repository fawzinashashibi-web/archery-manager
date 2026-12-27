-- Archery Manager V2
-- Persist statutory offices independently from application responsibilities.
begin;

create table public.organization_statutory_board_compositions (
  organization_id uuid primary key
    references public.organizations(id) on delete restrict,
  composition jsonb not null,
  version integer not null default 1,
  updated_by_account_id uuid not null
    references public.user_accounts(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_statutory_board_compositions_version_check check (version >= 1),
  constraint organization_statutory_board_compositions_shape_check check (
    pg_catalog.jsonb_typeof(composition) is not distinct from 'object'
    and composition->>'schemaVersion' is not distinct from '1'
    and pg_catalog.jsonb_typeof(composition->'offices') = 'array'
    and case when pg_catalog.jsonb_typeof(composition->'offices') = 'array' then pg_catalog.jsonb_array_length(composition->'offices') between 1 and 40 else false end
    and pg_catalog.octet_length(composition::text) <= 16384
  )
);

create table public.organization_statutory_board_composition_history (
  id bigint generated always as identity primary key,
  organization_id uuid not null
    references public.organizations(id) on delete restrict,
  version integer not null,
  composition jsonb not null,
  changed_by_account_id uuid not null
    references public.user_accounts(id) on delete restrict,
  changed_at timestamptz not null default pg_catalog.clock_timestamp(),
  unique (organization_id, version),
  constraint organization_statutory_board_composition_history_shape_check check (
    pg_catalog.jsonb_typeof(composition) is not distinct from 'object'
    and composition->>'schemaVersion' is not distinct from '1'
    and pg_catalog.jsonb_typeof(composition->'offices') = 'array'
    and case when pg_catalog.jsonb_typeof(composition->'offices') = 'array' then pg_catalog.jsonb_array_length(composition->'offices') between 1 and 40 else false end
    and pg_catalog.octet_length(composition::text) <= 16384
  )
);

comment on table public.organization_statutory_board_compositions is
  'Current statutory office composition declared by the organization. Separate from Archery Manager application responsibility assignments.';
comment on table public.organization_statutory_board_composition_history is
  'Append-only version history of statutory office composition changes.';
comment on column public.organization_statutory_board_compositions.composition is
  'Versioned JSON document: schemaVersion 1 and offices with id, label, holderAccountId and source. No statutory President is mandatory.';

create index organization_statutory_board_composition_history_idx
  on public.organization_statutory_board_composition_history(organization_id, version desc);

create function app_private.prevent_statutory_board_history_mutation()
returns trigger language plpgsql set search_path = ''
as $$
begin
  raise exception 'Statutory board composition history is append-only'
    using errcode = '55000';
end;
$$;

revoke all on function app_private.prevent_statutory_board_history_mutation()
  from public, anon, authenticated, service_role;
create trigger organization_statutory_board_history_immutable
before update or delete on public.organization_statutory_board_composition_history
for each row execute function app_private.prevent_statutory_board_history_mutation();
create trigger organization_statutory_board_history_no_truncate
before truncate on public.organization_statutory_board_composition_history
for each statement execute function app_private.prevent_statutory_board_history_mutation();

alter table public.organization_statutory_board_compositions enable row level security;
alter table public.organization_statutory_board_compositions force row level security;
alter table public.organization_statutory_board_composition_history enable row level security;
alter table public.organization_statutory_board_composition_history force row level security;
revoke all on table public.organization_statutory_board_compositions,
  public.organization_statutory_board_composition_history
  from public, anon, authenticated, service_role;
grant select, insert, update on table public.organization_statutory_board_compositions to service_role;
grant select, insert on table public.organization_statutory_board_composition_history to service_role;
grant usage, select on sequence public.organization_statutory_board_composition_history_id_seq to service_role;

create function app_private.assert_active_organization_president(
  p_organization_id uuid,
  p_actor uuid
)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;
  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id and m.organization_id = p_organization_id
     and m.status = 'active' and m.joined_on <= current_date
    join public.organization_office_assignments a
      on a.organization_id = m.organization_id and a.account_id = m.account_id
     and a.office_code = 'president' and a.status = 'active'
     and a.assigned_on <= current_date
    where u.id = p_actor and u.status = 'active'
  ) then
    raise exception 'Only the active application President may manage statutory composition'
      using errcode = '42501';
  end if;
end;
$$;
revoke all on function app_private.assert_active_organization_president(uuid, uuid)
  from public, anon, authenticated, service_role;

create function public.get_organization_statutory_board_composition(p_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_result jsonb;
begin
  perform app_private.assert_active_organization_president(p_organization_id, v_actor);
  select pg_catalog.jsonb_build_object(
    'organization_id', o.id,
    'display_name', o.display_name,
    'version', coalesce(c.version, 0),
    'composition', coalesce(c.composition, pg_catalog.jsonb_build_object(
      'schemaVersion', 1,
      'offices', pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('id','president','label','Président','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','vice-president','label','Vice-président','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','secretary','label','Secrétaire','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','secretary-adjunct','label','Secrétaire adjoint','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','treasurer','label','Trésorier','holderAccountId',null,'source','template'),
        pg_catalog.jsonb_build_object('id','treasurer-adjunct','label','Trésorier adjoint','holderAccountId',null,'source','template')
      )
    )),
    'eligible_members', coalesce((
      select pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('account_id', m.account_id, 'email', au.email)
        order by au.email
      )
      from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      join auth.users au on au.id = m.account_id
      where m.organization_id = o.id and m.status = 'active' and m.joined_on <= current_date
    ), '[]'::jsonb)
  ) into v_result
  from public.organizations o
  left join public.organization_statutory_board_compositions c on c.organization_id = o.id
  where o.id = p_organization_id;
  if v_result is null then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;
  return v_result;
end;
$$;

create function public.save_organization_statutory_board_composition(
  p_organization_id uuid,
  p_composition jsonb,
  p_expected_version integer
)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_office jsonb;
  v_id text;
  v_label text;
  v_holder uuid;
  v_source text;
  v_ids text[] := array[]::text[];
  v_version integer;
  v_next_version integer;
begin
  perform app_private.assert_active_organization_president(p_organization_id, v_actor);
  if p_expected_version is null or p_expected_version < 0 then
    raise exception 'Expected composition version is invalid' using errcode = '22023';
  end if;
  if p_composition is null
    or pg_catalog.jsonb_typeof(p_composition) is distinct from 'object'
    or p_composition->>'schemaVersion' is distinct from '1'
    or pg_catalog.jsonb_typeof(p_composition->'offices') is distinct from 'array'
    or pg_catalog.octet_length(p_composition::text) > 16384
  then
    raise exception 'Statutory composition is invalid' using errcode = '22023';
  end if;
  if pg_catalog.jsonb_array_length(p_composition->'offices') not between 1 and 40 then
    raise exception 'Statutory composition must contain between 1 and 40 offices' using errcode = '22023';
  end if;

  for v_office in select value from pg_catalog.jsonb_array_elements(p_composition->'offices')
  loop
    v_id := v_office->>'id';
    v_label := v_office->>'label';
    v_source := v_office->>'source';
    if pg_catalog.jsonb_typeof(v_office) <> 'object'
      or v_id is null or v_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or pg_catalog.char_length(v_id) > 60
      or v_label is null or pg_catalog.char_length(pg_catalog.btrim(v_label)) not between 2 and 100
      or v_source is null or v_source not in ('template','custom')
      or not (v_office ? 'holderAccountId')
    then
      raise exception 'A statutory office contains invalid fields' using errcode = '22023';
    end if;
    if v_id = any(v_ids) then
      raise exception 'Statutory office identifiers must be unique' using errcode = '22023';
    end if;
    v_ids := pg_catalog.array_append(v_ids, v_id);
    if v_office->'holderAccountId' <> 'null'::jsonb then
      begin
        v_holder := (v_office->>'holderAccountId')::uuid;
      exception when others then
        raise exception 'Statutory office holder account is invalid' using errcode = '22023';
      end;
      if not exists (
        select 1 from public.organization_memberships m
        join public.user_accounts u on u.id = m.account_id
        where m.organization_id = p_organization_id and m.account_id = v_holder
          and m.status = 'active' and m.joined_on <= current_date and u.status = 'active'
      ) then
        raise exception 'Each statutory office holder must be an active organization member'
          using errcode = '42501';
      end if;
    end if;
  end loop;

  perform 1 from public.organizations where id = p_organization_id for update;
  if not found then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;
  select version into v_version
    from public.organization_statutory_board_compositions
    where organization_id = p_organization_id for update;
  v_version := coalesce(v_version, 0);
  if v_version <> p_expected_version then
    raise exception 'Statutory composition has changed; reload before saving'
      using errcode = '40001';
  end if;
  v_next_version := v_version + 1;

  insert into public.organization_statutory_board_compositions(
    organization_id, composition, version, updated_by_account_id
  ) values (p_organization_id, p_composition, v_next_version, v_actor)
  on conflict (organization_id) do update set
    composition = excluded.composition,
    version = excluded.version,
    updated_by_account_id = excluded.updated_by_account_id,
    updated_at = pg_catalog.clock_timestamp();

  insert into public.organization_statutory_board_composition_history(
    organization_id, version, composition, changed_by_account_id
  ) values (p_organization_id, v_next_version, p_composition, v_actor);

  perform app_private.write_audit_event(
    v_actor, 'organization.statutory_board_composition.updated',
    'organization', p_organization_id, 'success',
    pg_catalog.jsonb_build_object('version', v_next_version, 'office_count', pg_catalog.jsonb_array_length(p_composition->'offices')),
    null
  );
  return v_next_version;
end;
$$;

revoke all on function public.get_organization_statutory_board_composition(uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.save_organization_statutory_board_composition(uuid, jsonb, integer)
  from public, anon, authenticated, service_role;
grant execute on function public.get_organization_statutory_board_composition(uuid) to authenticated;
grant execute on function public.save_organization_statutory_board_composition(uuid, jsonb, integer) to authenticated;

commit;
