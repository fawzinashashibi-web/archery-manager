-- Archery Manager V2
-- Keep board-change reads limited to currently active members with active accounts.
-- Historical participation alone must not preserve access after suspension or resignation.

begin;

alter function public.get_organization_board_change_cycle(uuid)
  set schema app_private;

alter function app_private.get_organization_board_change_cycle(uuid)
  rename to get_organization_board_change_cycle_unfiltered;

revoke all on function app_private.get_organization_board_change_cycle_unfiltered(uuid)
  from public, anon, authenticated, service_role;

create function public.get_organization_board_change_cycle(
  p_organization_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor_account_id uuid := auth.uid();
begin
  if v_actor_account_id is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    join public.organization_memberships m
      on m.account_id = u.id
     and m.organization_id = p_organization_id
     and m.status = 'active'
    where u.id = v_actor_account_id
      and u.status = 'active'
  ) then
    raise exception 'An active account and membership are required to inspect this organization'
      using errcode = '42501';
  end if;

  return app_private.get_organization_board_change_cycle_unfiltered(
    p_organization_id
  );
end;
$$;

revoke all on function public.get_organization_board_change_cycle(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.get_organization_board_change_cycle(uuid)
  to authenticated;

comment on function public.get_organization_board_change_cycle(uuid) is
  'Participant-scoped board-change read. Requires an active personal account and active organization membership before applying the existing independent-reporter visibility rules.';

commit;
