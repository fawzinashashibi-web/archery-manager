-- Archery Manager V2
-- Expose a minimal, private, read-only statutory composition history.
begin;
create function public.get_organization_statutory_board_composition_history(p_organization_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_history jsonb;
begin
  perform app_private.assert_active_organization_president(p_organization_id, v_actor);
  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then
    raise exception 'Organization not found' using errcode = 'P0002';
  end if;

  select coalesce(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'version', h.version,
        'changed_at', h.changed_at,
        'office_count', pg_catalog.jsonb_array_length(h.composition->'offices')
      ) order by h.version desc
    ),
    '[]'::jsonb
  )
  into v_history
  from (
    select version, changed_at, composition
    from public.organization_statutory_board_composition_history
    where organization_id = p_organization_id
    order by version desc
    limit 25
  ) h;

  return v_history;
end;
$$;
revoke all on function public.get_organization_statutory_board_composition_history(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_organization_statutory_board_composition_history(uuid)
  to authenticated;
comment on function public.get_organization_statutory_board_composition_history(uuid) is
  'Returns the latest 25 statutory composition versions without exposing personal account identifiers or email addresses.';
commit;
