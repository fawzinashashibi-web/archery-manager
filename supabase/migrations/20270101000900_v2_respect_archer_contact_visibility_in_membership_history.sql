-- Archery Manager V2
-- Membership history follows the same explicit contact-sharing policy.
begin;

create or replace function public.get_organization_membership_events(
  p_organization_id uuid,p_limit integer default 100
)
returns table(
  event_id bigint,membership_id uuid,account_id uuid,member_email text,event_type text,
  effective_on date,actor_account_id uuid,actor_email text,source_kind text,reason text,recorded_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_limit is null or p_limit<1 or p_limit>200 then
    raise exception 'The requested history limit must be between 1 and 200' using errcode='22023';
  end if;
  if not (
    app_private.organization_actor_has_presidential_authority(p_organization_id)
    or app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor)
  ) then
    raise exception 'Not authorized to view membership history in this Organization' using errcode='42501';
  end if;
  return query
    select e.id,e.membership_id,e.account_id,
      case when exists(
        select 1 from public.archer_profile_visibility v
        where v.account_id=e.account_id and v.field_key='contact_email'
          and 'affiliated_organization'=any(v.enabled_audiences)
      ) then member.email::text else null::text end,
      e.event_type,e.effective_on,e.actor_account_id,null::text,
      e.source_kind,nullif(e.metadata->>'reason',''),e.recorded_at
    from public.organization_membership_events e
    left join auth.users member on member.id=e.account_id
    where e.organization_id=p_organization_id
    order by e.effective_on desc,e.recorded_at desc,e.id desc
    limit p_limit;
end;
$$;

revoke all on function public.get_organization_membership_events(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_membership_events(uuid,integer) to authenticated;
comment on function public.get_organization_membership_events(uuid,integer) is
  'Returns an Organization-scoped membership timeline. Member email appears only with explicit affiliated_organization consent; private emails of acting officers are never exposed.';

commit;
