-- Preserve the V1 distinction between individual sessions and collective training.
begin;
alter table public.archer_training_sessions
 add column training_mode text not null default 'individual'
 check(training_mode in ('individual','collective'));

create or replace function public.get_my_archer_training_sessions()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',s.id,'training_date',s.training_date,'title',s.title,'location',s.location,
  'duration_minutes',s.duration_minutes,'notes',s.notes,'training_mode',s.training_mode,
  'created_at',s.created_at,'updated_at',s.updated_at
 ) order by s.training_date desc,s.created_at desc,s.id),'[]'::jsonb)
 into v_result from public.archer_training_sessions s where s.account_id=v_actor;
 return v_result;
end;
$$;

create function public.set_my_archer_training_mode(p_session_id uuid,p_training_mode text)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;v_course_count integer;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if p_training_mode not in ('individual','collective') then raise exception 'Invalid training mode' using errcode='22023'; end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select count(*) into v_course_count from public.archer_training_courses c where c.session_id=p_session_id and c.account_id=v_actor;
 if p_training_mode='collective' and v_course_count>1 then
  raise exception 'A collective training session can have only one shared course' using errcode='23514';
 end if;
 update public.archer_training_sessions set training_mode=p_training_mode where id=p_session_id and account_id=v_actor;
end;
$$;

create function app_private.enforce_collective_training_single_course()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 if exists(select 1 from public.archer_training_sessions s where s.id=new.session_id and s.account_id=new.account_id and s.training_mode='collective')
  and exists(select 1 from public.archer_training_courses c where c.session_id=new.session_id and c.account_id=new.account_id) then
  raise exception 'A collective training session can have only one shared course' using errcode='23514';
 end if;
 return new;
end;
$$;
revoke all on function app_private.enforce_collective_training_single_course() from public,anon,authenticated;
create trigger archer_training_courses_enforce_collective_single_course
before insert on public.archer_training_courses
for each row execute function app_private.enforce_collective_training_single_course();

revoke all on function public.get_my_archer_training_sessions() from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_sessions() to authenticated;
revoke all on function public.set_my_archer_training_mode(uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.set_my_archer_training_mode(uuid,text) to authenticated;
comment on column public.archer_training_sessions.training_mode is
 'V1-equivalent activity mode. Collective sessions use one common course shared by all participants; individual sessions may contain multiple courses.';
commit;
