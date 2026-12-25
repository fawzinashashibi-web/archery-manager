-- Archery Manager V2
-- Return only the minimum identity data needed to assign statutory offices.
create or replace function public.get_organization_statutory_board_composition(p_organization_id uuid)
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
      select pg_catalog.jsonb_agg(m.account_id order by m.account_id)
      from public.organization_memberships m
      join public.user_accounts u on u.id = m.account_id and u.status = 'active'
      where m.organization_id = o.id
        and m.status = 'active'
        and m.joined_on <= current_date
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

revoke all on function public.get_organization_statutory_board_composition(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_organization_statutory_board_composition(uuid)
  to authenticated;
