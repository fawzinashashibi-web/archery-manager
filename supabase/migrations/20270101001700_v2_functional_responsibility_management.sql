-- President-only administration of functional responsibilities and their active member assignments.
begin;

create function public.get_organization_functional_responsibility_management(p_organization_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_result jsonb;
begin
  if auth.uid() is null or not app_private.is_active_organization_president(p_organization_id,auth.uid()) then
    raise exception 'Only the active President may manage functional responsibilities' using errcode='42501';
  end if;
  select pg_catalog.jsonb_build_object(
    'organization_id',o.id,
    'display_name',o.display_name,
    'responsibilities',coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id',r.id,'title',r.title,'description',r.description,
        'is_custom',r.is_custom,'status',r.status,
        'assignments',coalesce((
          select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
            'assignment_id',a.id,'account_id',a.account_id,'email',u.email,
            'assigned_on',a.assigned_on,'ended_on',a.ended_on,'end_reason',a.end_reason,
            'status',case when a.ended_on is null then 'active' else 'ended' end
          ) order by a.assigned_on desc,a.created_at desc)
          from public.organization_functional_responsibility_assignments a
          join auth.users u on u.id=a.account_id
          where a.organization_id=r.organization_id and a.responsibility_id=r.id
        ),'[]'::jsonb)
      ) order by r.is_custom,r.title)
      from public.organization_functional_responsibilities r
      where r.organization_id=o.id
    ),'[]'::jsonb),
    'eligible_members',coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'account_id',m.account_id,'email',au.email
      ) order by au.email)
      from public.organization_memberships m
      join public.user_accounts u on u.id=m.account_id and u.status='active'
      join auth.users au on au.id=m.account_id
      where m.organization_id=o.id and m.status='active' and m.joined_on<=current_date
    ),'[]'::jsonb)
  ) into v_result
  from public.organizations o where o.id=p_organization_id;
  if v_result is null then raise exception 'Organization not found' using errcode='P0002'; end if;
  return v_result;
end;
$$;

create function public.create_organization_functional_responsibility(
  p_organization_id uuid,p_title text,p_description text default null
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid; v_title text:=pg_catalog.btrim(p_title); v_description text:=nullif(pg_catalog.btrim(p_description),'');
begin
  if auth.uid() is null or not app_private.is_active_organization_president(p_organization_id,auth.uid()) then
    raise exception 'Only the active President may create functional responsibilities' using errcode='42501';
  end if;
  if v_title is null or pg_catalog.char_length(v_title) not between 2 and 120
    or (v_description is not null and pg_catalog.char_length(v_description)>2000) then
    raise exception 'Invalid functional responsibility title or description' using errcode='22023';
  end if;
  insert into public.organization_functional_responsibilities
    (organization_id,title,description,responsibility_key,is_custom,status,created_by_account_id)
  values(p_organization_id,v_title,v_description,null,true,'active',auth.uid())
  returning id into v_id;
  perform app_private.write_audit_event(auth.uid(),'organization.functional_responsibility_created','organization',
    p_organization_id,'success',pg_catalog.jsonb_build_object('responsibility_id',v_id,'title',v_title),null);
  return v_id;
end;
$$;

create function public.assign_organization_functional_responsibility(
  p_organization_id uuid,p_responsibility_id uuid,p_account_id uuid
) returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
  if auth.uid() is null or not app_private.is_active_organization_president(p_organization_id,auth.uid()) then
    raise exception 'Only the active President may assign functional responsibilities' using errcode='42501';
  end if;
  if not exists(select 1 from public.organization_functional_responsibilities r
    where r.id=p_responsibility_id and r.organization_id=p_organization_id and r.status='active') then
    raise exception 'Active functional responsibility not found' using errcode='22023';
  end if;
  if not exists(select 1 from public.user_accounts u
    join public.organization_memberships m on m.account_id=u.id and m.organization_id=p_organization_id
      and m.status='active' and m.joined_on<=current_date
    where u.id=p_account_id and u.status='active') then
    raise exception 'The assigned person must be an active member with an active account' using errcode='23514';
  end if;
  insert into public.organization_functional_responsibility_assignments
    (organization_id,responsibility_id,account_id,assigned_by_account_id)
  values(p_organization_id,p_responsibility_id,p_account_id,auth.uid())
  returning id into v_id;
  perform app_private.write_audit_event(auth.uid(),'organization.functional_responsibility_assigned','organization',
    p_organization_id,'success',pg_catalog.jsonb_build_object(
      'assignment_id',v_id,'responsibility_id',p_responsibility_id,'account_id',p_account_id
    ),null);
  return v_id;
end;
$$;

create function public.end_organization_functional_responsibility(
  p_organization_id uuid,p_assignment_id uuid,p_reason text
) returns boolean language plpgsql security definer set search_path=''
as $$
declare v_assignment public.organization_functional_responsibility_assignments%rowtype;
  v_reason text:=pg_catalog.btrim(p_reason);
begin
  if auth.uid() is null or not app_private.is_active_organization_president(p_organization_id,auth.uid()) then
    raise exception 'Only the active President may end functional responsibility assignments' using errcode='42501';
  end if;
  if v_reason is null or pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'A reason of 3 to 500 characters is required' using errcode='22023';
  end if;
  select * into v_assignment from public.organization_functional_responsibility_assignments
  where id=p_assignment_id and organization_id=p_organization_id and ended_on is null for update;
  if not found then raise exception 'Active functional responsibility assignment not found' using errcode='P0002'; end if;
  update public.organization_functional_responsibility_assignments
  set ended_on=current_date,ended_by_account_id=auth.uid(),end_reason=v_reason
  where id=p_assignment_id;
  perform app_private.write_audit_event(auth.uid(),'organization.functional_responsibility_ended','organization',
    p_organization_id,'success',pg_catalog.jsonb_build_object(
      'assignment_id',p_assignment_id,'responsibility_id',v_assignment.responsibility_id,
      'account_id',v_assignment.account_id,'reason',v_reason
    ),null);
  return true;
end;
$$;

revoke all on function public.get_organization_functional_responsibility_management(uuid) from public,anon,authenticated,service_role;
revoke all on function public.create_organization_functional_responsibility(uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function public.assign_organization_functional_responsibility(uuid,uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.end_organization_functional_responsibility(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_functional_responsibility_management(uuid) to authenticated;
grant execute on function public.create_organization_functional_responsibility(uuid,text,text) to authenticated;
grant execute on function public.assign_organization_functional_responsibility(uuid,uuid,uuid) to authenticated;
grant execute on function public.end_organization_functional_responsibility(uuid,uuid,text) to authenticated;

commit;
