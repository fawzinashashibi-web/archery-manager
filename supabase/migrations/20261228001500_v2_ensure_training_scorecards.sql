-- Backfill any missing participant/course score sheets on demand.
begin;
create function public.create_my_archer_training_missing_scorecards(p_session_id uuid,p_course_id uuid default null)
returns integer language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_inserted integer;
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
 insert into public.archer_training_participant_scorecards(owner_account_id,session_id,participant_id,course_id)
 select v_actor,p_session_id,p.id,c.id
 from public.archer_training_participants p
 join public.archer_training_courses c on c.account_id=v_actor and c.session_id=p_session_id
 where p.owner_account_id=v_actor and p.session_id=p_session_id and p.status<>'withdrawn'
  and (p_course_id is null or c.id=p_course_id)
 on conflict(participant_id,course_id) do nothing;
 get diagnostics v_inserted=row_count;
 return v_inserted;
end;
$$;
revoke all on function public.create_my_archer_training_missing_scorecards(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.create_my_archer_training_missing_scorecards(uuid,uuid) to authenticated;
commit;
