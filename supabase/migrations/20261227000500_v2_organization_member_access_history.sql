begin;
create function public.get_organization_member_access_events(p_organization_id uuid,p_limit integer default 100)
returns table(event_id bigint,membership_id uuid,account_id uuid,member_email text,event_type text,actor_account_id uuid,actor_email text,reason text,recorded_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then
    raise exception 'The requested history limit must be between 1 and 200' using errcode='22023';
  end if;
  if not app_private.has_organization_technical_permission(p_organization_id,'manage_access') then
    raise exception 'Not authorized to view member access history in this Organization' using errcode='42501';
  end if;
  return query
    select e.id,e.membership_id,e.account_id,member.email::text,e.event_type,
      e.actor_account_id,actor.email::text,e.reason,e.recorded_at
    from public.organization_member_access_events e
    left join auth.users member on member.id=e.account_id
    left join auth.users actor on actor.id=e.actor_account_id
    where e.organization_id=p_organization_id
    order by e.recorded_at desc,e.id desc limit p_limit;
end;
$$;
revoke all on function public.get_organization_member_access_events(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_member_access_events(uuid,integer) to authenticated;
comment on function public.get_organization_member_access_events(uuid,integer) is
  'Returns the latest organization-scoped access decisions to authorized managers with actor, subject, reason and timestamp.';
commit;
