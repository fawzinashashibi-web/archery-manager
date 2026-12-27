-- Allow authorized Organization officers to correct a scheduled calendar activity.
begin;
create function public.update_organization_activity(
 p_organization_id uuid,p_activity_id uuid,p_activity_type text,p_title text,
 p_description text,p_location text,p_starts_at timestamp without time zone,
 p_ends_at timestamp without time zone
) returns void
language plpgsql security definer set search_path = '' as $$
declare
 v_actor uuid:=auth.uid();
 v_title text:=pg_catalog.btrim(coalesce(p_title,''));
 v_description text:=coalesce(p_description,'');
 v_location text:=nullif(pg_catalog.btrim(coalesce(p_location,'')),'');
 v_before public.organization_activities%rowtype;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if p_activity_type not in ('organization_training','competition','event')
  or pg_catalog.char_length(v_title) not between 2 and 160
  or pg_catalog.char_length(v_description)>4000
  or (v_location is not null and pg_catalog.char_length(v_location)>240)
  or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at then
  raise exception 'Invalid Organization activity details' using errcode='22023';
 end if;
 if not exists(select 1 from public.organizations o where o.id=p_organization_id and o.verification_status='verified') then
  raise exception 'Only a verified Organization can manage published activities' using errcode='42501';
 end if;
 if not app_private.organization_actor_has_presidential_authority(p_organization_id) then
  raise exception 'Only the President or a Vice-President with active presidential delegation can edit Organization activities' using errcode='42501';
 end if;
 select * into v_before from public.organization_activities
  where id=p_activity_id and organization_id=p_organization_id and status='scheduled'
  for update;
 if not found then raise exception 'Scheduled Organization activity not found' using errcode='P0002'; end if;
 update public.organization_activities set
  activity_type=p_activity_type,title=v_title,description=v_description,location=v_location,
  starts_at=p_starts_at,ends_at=p_ends_at
 where id=p_activity_id and organization_id=p_organization_id and status='scheduled';
 perform app_private.write_audit_event(v_actor,'organization.activity.updated','organization',p_organization_id,'success',
  pg_catalog.jsonb_build_object('activity_id',p_activity_id,
   'previous',pg_catalog.jsonb_build_object('activity_type',v_before.activity_type,'title',v_before.title,'starts_at',v_before.starts_at,'ends_at',v_before.ends_at),
   'current',pg_catalog.jsonb_build_object('activity_type',p_activity_type,'title',v_title,'starts_at',p_starts_at,'ends_at',p_ends_at)),null);
end;
$$;
revoke all on function public.update_organization_activity(uuid,uuid,text,text,text,text,timestamp without time zone,timestamp without time zone)
 from public,anon,authenticated,service_role;
grant execute on function public.update_organization_activity(uuid,uuid,text,text,text,text,timestamp without time zone,timestamp without time zone)
 to authenticated;
comment on function public.update_organization_activity(uuid,uuid,text,text,text,text,timestamp without time zone,timestamp without time zone) is
 'Edits a scheduled shared Organization activity with an audit snapshot; restricted to the President or a Vice-President with active presidential delegation.';
commit;
