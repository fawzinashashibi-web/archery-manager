-- Archery Manager V2
-- Lot 1 — scoped editing of an organization's draft identity.
-- Only the active provisional President can edit the two identity fields while
-- the organization is still a draft. Verification and lifecycle state are
-- never changed through this RPC.

begin;

create function public.update_my_organization_draft(
  p_organization_id uuid,
  p_display_name text,
  p_legal_name text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
begin
  v_actor := auth.uid();
  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  if not exists (
    select 1
    from public.user_accounts u
    where u.id = v_actor
      and u.status = 'active'
  ) then
    raise exception 'An active personal account is required'
      using errcode = '42501';
  end if;

  update public.organizations o
  set display_name = pg_catalog.btrim(p_display_name),
      legal_name = nullif(pg_catalog.btrim(p_legal_name), '')
  where o.id = p_organization_id
    and o.verification_status = 'draft'
    and exists (
      select 1
      from public.organization_memberships m
      where m.organization_id = o.id
        and m.account_id = v_actor
        and m.status = 'active'
    )
    and exists (
      select 1
      from public.organization_office_assignments a
      where a.organization_id = o.id
        and a.account_id = v_actor
        and a.office_code = 'president'
        and a.status = 'active'
    );

  if not found then
    raise exception 'Draft organization not found or you are not its active provisional President'
      using errcode = '42501';
  end if;

  perform app_private.write_audit_event(
    v_actor,
    'organization.draft_updated',
    'organization',
    p_organization_id,
    'success',
    '{}'::jsonb,
    null
  );
end;
$$;

revoke all on function public.update_my_organization_draft(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.update_my_organization_draft(uuid, text, text)
  to authenticated;

comment on function public.update_my_organization_draft(uuid, text, text) is
  'Updates only display_name and legal_name of a draft organization when the caller is its active provisional President. Verification status and responsibility assignments cannot be changed here.';

commit;
