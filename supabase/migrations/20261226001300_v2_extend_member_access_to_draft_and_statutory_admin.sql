-- Archery Manager V2
-- Complete effective-access enforcement for draft identity and statutory
-- board administration RPCs.
begin;

create or replace function app_private.assert_active_organization_president(
  p_organization_id uuid,p_actor uuid
)
returns void
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if p_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id,p_actor)
    or not exists (
      select 1
      from public.user_accounts u
      join public.organization_memberships m
        on m.account_id=u.id and m.organization_id=p_organization_id
       and m.status='active' and m.joined_on<=current_date
      join public.organization_office_assignments a
        on a.organization_id=m.organization_id and a.account_id=m.account_id
       and a.office_code='president' and a.status='active'
       and a.assigned_on<=current_date
      where u.id=p_actor and u.status='active'
    ) then
    raise exception 'Only the active application President with effective Organization space access may manage statutory composition'
      using errcode='42501';
  end if;
end;
$$;
revoke all on function app_private.assert_active_organization_president(uuid,uuid)
  from public,anon,authenticated,service_role;

create or replace function public.update_my_organization_draft(
  p_organization_id uuid,p_display_name text,p_legal_name text default null
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not app_private.has_organization_member_space_access(p_organization_id,v_actor)
    or not app_private.organization_actor_has_presidential_authority(p_organization_id)
    or not exists (
      select 1 from public.organizations o
      where o.id=p_organization_id and o.verification_status='draft'
    ) then
    raise exception 'Draft organization not found or caller lacks active provisional President access'
      using errcode='42501';
  end if;
  if p_display_name is null or pg_catalog.char_length(pg_catalog.btrim(p_display_name)) not between 2 and 120
    or (p_legal_name is not null and pg_catalog.char_length(pg_catalog.btrim(p_legal_name))>160) then
    raise exception 'Organization identity fields are invalid' using errcode='22023';
  end if;
  update public.organizations
  set display_name=pg_catalog.btrim(p_display_name),
      legal_name=nullif(pg_catalog.btrim(p_legal_name),'')
  where id=p_organization_id and verification_status='draft';
  perform app_private.write_audit_event(v_actor,'organization.draft_updated',
    'organization',p_organization_id,'success','{}'::jsonb,null);
end;
$$;
revoke all on function public.update_my_organization_draft(uuid,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.update_my_organization_draft(uuid,text,text) to authenticated;

comment on function app_private.assert_active_organization_president(uuid,uuid) is
  'Requires both an active application President assignment and effective organization-scoped space access before statutory composition reads or writes.';
comment on function public.update_my_organization_draft(uuid,text,text) is
  'Updates only the identity fields of a draft Organization when the caller has effective space access and active presidential application authority.';

commit;
