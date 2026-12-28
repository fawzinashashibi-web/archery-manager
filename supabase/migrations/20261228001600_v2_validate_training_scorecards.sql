-- Let the session owner mark pending scorecards as completed without locking later edits.
begin;
create function public.validate_my_archer_training_pending_scorecards(p_session_id uuid,p_course_id uuid default null)
returns integer language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_updated integer;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 if p_course_id is not null and not exists(select 1 from public.archer_training_courses c where c.id=p_course_id and c.session_id=p_session_id and c.account_id=v_actor) then
  raise exception 'Training course not found' using errcode='42501';
 end if;
 update public.archer_training_participant_scorecards sc set status='completed'
 where sc.owner_account_id=v_actor and sc.session_id=p_session_id and sc.status='in_progress'
  and (p_course_id is null or sc.course_id=p_course_id);
 get diagnostics v_updated=row_count;
 return v_updated;
end;
$$;
revoke all on function public.validate_my_archer_training_pending_scorecards(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.validate_my_archer_training_pending_scorecards(uuid,uuid) to authenticated;
commit;
