-- Safely delete an owned training course only while it has no recorded scoring data.
begin;
create function public.delete_my_archer_training_course(p_course_id uuid)
returns boolean language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_status public.user_account_status;
 v_session_id uuid;
 v_order integer;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 select c.session_id,c.course_order into v_session_id,v_order
 from public.archer_training_courses c
 where c.id=p_course_id and c.account_id=v_actor
 for update;
 if not found then raise exception 'Training course not found' using errcode='42501'; end if;
 perform 1 from public.archer_training_sessions s where s.id=v_session_id and s.account_id=v_actor for update;
 if not found then raise exception 'Training session not found' using errcode='42501'; end if;
 if exists(select 1 from public.archer_training_scorecard_shots m where m.account_id=v_actor and m.session_id=v_session_id) then
  raise exception 'A course cannot be deleted while this session contains recorded arrow marks' using errcode='23503';
 end if;
 if exists(select 1 from public.archer_training_participant_scorecards sc where sc.owner_account_id=v_actor and sc.course_id=p_course_id) then
  raise exception 'A course cannot be deleted while participant score sheets are associated with it' using errcode='23503';
 end if;
 delete from public.archer_training_courses where id=p_course_id and account_id=v_actor;
 -- Re-number the remaining courses atomically. The session/order unique constraint is deferred.
 with ordered_courses as (
  select c.id,pg_catalog.row_number() over(order by c.course_order,c.id)::integer as new_order
  from public.archer_training_courses c
  where c.account_id=v_actor and c.session_id=v_session_id
 )
 update public.archer_training_courses c
 set course_order=o.new_order
 from ordered_courses o
 where c.id=o.id;
 return true;
end;
$$;
revoke all on function public.delete_my_archer_training_course(uuid) from public,anon,authenticated,service_role;
grant execute on function public.delete_my_archer_training_course(uuid) to authenticated;
comment on function public.delete_my_archer_training_course(uuid) is
 'Deletes an owned course only when no session arrow marks or participant scorecards exist; dependent empty course scorecard records cascade with the course.';
commit;
