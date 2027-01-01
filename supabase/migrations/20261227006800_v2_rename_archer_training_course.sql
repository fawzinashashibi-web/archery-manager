-- Rename the display metadata of an owned course without changing its frozen scoring snapshot.
begin;

create function public.rename_my_archer_training_course(p_course_id uuid,p_course_name text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_status public.user_account_status;
 v_name text:=pg_catalog.btrim(coalesce(p_course_name,''));
 v_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if p_course_id is null or pg_catalog.char_length(v_name) not between 1 and 160 then
  raise exception 'Invalid course name' using errcode='22023';
 end if;
 update public.archer_training_courses c
 set course_name=v_name
 where c.id=p_course_id and c.account_id=v_actor
   and exists(select 1 from public.archer_training_sessions s
     where s.id=c.session_id and s.account_id=v_actor)
 returning c.id into v_id;
 if v_id is null then raise exception 'Training course not found' using errcode='42501'; end if;
 return v_id;
end;
$$;

revoke all on function public.rename_my_archer_training_course(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.rename_my_archer_training_course(uuid,text) to authenticated;
comment on function public.rename_my_archer_training_course(uuid,text) is
 'Renames only the display metadata of an owned Archer training course. Its immutable configuration snapshot and existing scorecards are untouched.';
commit;
