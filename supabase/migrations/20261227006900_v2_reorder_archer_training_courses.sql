-- Permit atomic permutations of display order without touching course snapshots or scorecards.
begin;

alter table public.archer_training_courses
  drop constraint archer_training_courses_session_order;
alter table public.archer_training_courses
  add constraint archer_training_courses_session_order
  unique(session_id,course_order) deferrable initially deferred;

create function public.reorder_my_archer_training_courses(p_session_id uuid,p_course_ids uuid[])
returns integer language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_status public.user_account_status;
 v_expected integer;
 v_requested integer;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if p_session_id is null or p_course_ids is null
   or pg_catalog.cardinality(p_course_ids) not between 1 and 100
   or exists(select 1 from pg_catalog.unnest(p_course_ids) id where id is null)
   or (select count(distinct id) from pg_catalog.unnest(p_course_ids) id)<>pg_catalog.cardinality(p_course_ids) then
  raise exception 'Invalid course ordering request' using errcode='22023';
 end if;
 perform 1 from public.archer_training_sessions s
 where s.id=p_session_id and s.account_id=v_actor for update;
 if not found then raise exception 'Training session not found' using errcode='42501'; end if;
 select count(*) into v_expected from public.archer_training_courses c
 where c.session_id=p_session_id and c.account_id=v_actor;
 select count(*) into v_requested from public.archer_training_courses c
 where c.session_id=p_session_id and c.account_id=v_actor and c.id=any(p_course_ids);
 if v_expected=0 or v_expected<>pg_catalog.cardinality(p_course_ids) or v_requested<>v_expected then
  raise exception 'The ordering must contain every course of this session exactly once' using errcode='22023';
 end if;
 update public.archer_training_courses c
 set course_order=u.position::integer
 from pg_catalog.unnest(p_course_ids) with ordinality as u(course_id,position)
 where c.id=u.course_id and c.session_id=p_session_id and c.account_id=v_actor;
 return v_expected;
end;
$$;

revoke all on function public.reorder_my_archer_training_courses(uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.reorder_my_archer_training_courses(uuid,uuid[]) to authenticated;
comment on function public.reorder_my_archer_training_courses(uuid,uuid[]) is
 'Atomically reorders all courses owned in one training session. Course snapshots and scorecards remain unchanged.';
commit;
