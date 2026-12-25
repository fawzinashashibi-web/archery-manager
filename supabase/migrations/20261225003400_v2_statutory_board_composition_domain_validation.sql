-- Archery Manager V2
-- Harden the statutory composition contract at the database boundary.
begin;

create function app_private.is_valid_statutory_board_composition(p_composition jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_office jsonb;
  v_id text;
  v_label text;
  v_source text;
  v_holder jsonb;
  v_ids text[] := array[]::text[];
begin
  if p_composition is null
    or pg_catalog.jsonb_typeof(p_composition) is distinct from 'object'
    or p_composition->>'schemaVersion' is distinct from '1'
    or pg_catalog.jsonb_typeof(p_composition->'offices') is distinct from 'array'
    or pg_catalog.jsonb_array_length(p_composition->'offices') not between 1 and 40
    or pg_catalog.octet_length(p_composition::text) > 16384
  then
    return false;
  end if;

  for v_office in
    select value from pg_catalog.jsonb_array_elements(p_composition->'offices')
  loop
    if pg_catalog.jsonb_typeof(v_office) is distinct from 'object' then
      return false;
    end if;
    v_id := v_office->>'id';
    v_label := v_office->>'label';
    v_source := v_office->>'source';
    v_holder := v_office->'holderAccountId';

    if v_id is null
      or v_id !~ '^[a-z0-9]+(-[a-z0-9]+)*$'
      or pg_catalog.char_length(v_id) > 60
      or v_label is null
      or pg_catalog.char_length(pg_catalog.btrim(v_label)) not between 2 and 100
      or v_source is null
      or v_source not in ('template', 'custom')
      or not (v_office ? 'holderAccountId')
      or (v_holder <> 'null'::jsonb
        and (pg_catalog.jsonb_typeof(v_holder) is distinct from 'string'
          or (v_holder #>> '{}') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'))
      or v_id = any(v_ids)
    then
      return false;
    end if;
    v_ids := pg_catalog.array_append(v_ids, v_id);
  end loop;

  return true;
exception when others then
  return false;
end;
$$;

revoke all on function app_private.is_valid_statutory_board_composition(jsonb)
  from public, anon, authenticated, service_role;

alter table public.organization_statutory_board_compositions
  add constraint organization_statutory_board_compositions_domain_check
  check (app_private.is_valid_statutory_board_composition(composition));

alter table public.organization_statutory_board_composition_history
  add constraint organization_statutory_board_composition_history_domain_check
  check (app_private.is_valid_statutory_board_composition(composition));

comment on function app_private.is_valid_statutory_board_composition(jsonb) is
  'Database-level validation for statutory composition documents: bounded office list, unique stable IDs, labels, source markers and optional UUID holders. Does not require a statutory President.';

commit;
