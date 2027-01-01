-- A collective training session shares its complete ordered programme, not just one course.
begin;

drop trigger if exists archer_training_courses_enforce_collective_single_course
 on public.archer_training_courses;
drop function if exists app_private.enforce_collective_training_single_course();

create or replace function public.set_my_archer_training_mode(p_session_id uuid,p_training_mode text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if p_training_mode not in ('individual','collective') then raise exception 'Invalid training mode' using errcode='22023'; end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 update public.archer_training_sessions set training_mode=p_training_mode where id=p_session_id and account_id=v_actor;
end;
$$;

revoke all on function public.set_my_archer_training_mode(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.set_my_archer_training_mode(uuid,text) to authenticated;
comment on column public.archer_training_sessions.training_mode is
 'Individual sessions and collective sessions may both contain multiple courses. In collective sessions, the ordered course programme is common to all participants.';
commit;
