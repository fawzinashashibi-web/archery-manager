-- Preserve optional bow type and sight usage on each individual training course score sheet.
begin;
alter table public.archer_training_courses
  add column bow_type text check (bow_type is null or bow_type in ('compound','recurve','longbow','historical_bow')),
  add column sight_used boolean,
  add column equipment_confirmed_at timestamptz;

create or replace function public.get_my_archer_training_courses(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_status public.user_account_status; v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',c.id,'session_id',c.session_id,'course_order',c.course_order,'course_name',c.course_name,
  'configuration_snapshot',c.configuration_snapshot,'created_at',c.created_at,
  'validated_target_count',c.validated_target_count,
  'bow_type',c.bow_type,'sight_used',c.sight_used,'equipment_confirmed_at',c.equipment_confirmed_at
 ) order by c.course_order,c.id),'[]'::jsonb)
 into v_result from public.archer_training_courses c
 where c.session_id=p_session_id and c.account_id=v_actor;
 return v_result;
end;
$$;

create function public.set_my_archer_training_course_equipment(
 p_course_id uuid,p_bow_type text,p_sight_used boolean
)
returns timestamptz language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_confirmed_at timestamptz;v_session_id uuid;v_snapshot jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if p_bow_type is not null and p_bow_type not in ('compound','recurve','longbow','historical_bow') then
  raise exception 'Invalid training bow type' using errcode='22023';
 end if;
 select c.session_id,c.configuration_snapshot into v_session_id,v_snapshot
 from public.archer_training_courses c
 where c.id=p_course_id and c.account_id=v_actor;
 if v_session_id is null then raise exception 'Training course not found' using errcode='42501'; end if;
 if exists(
  select 1 from public.archer_training_scorecard_shots shot
  where shot.session_id=v_session_id and shot.account_id=v_actor
   and exists(select 1 from pg_catalog.jsonb_array_elements(v_snapshot->'targets') t
    where t->'target'->>'id'=shot.target_id::text)
 ) then
  raise exception 'Training equipment is locked after the first arrow is recorded' using errcode='55000';
 end if;
 v_confirmed_at:=pg_catalog.clock_timestamp();
 update public.archer_training_courses
 set bow_type=p_bow_type,sight_used=p_sight_used,equipment_confirmed_at=v_confirmed_at
 where id=p_course_id and account_id=v_actor;
 return v_confirmed_at;
end;
$$;
revoke all on function public.set_my_archer_training_course_equipment(uuid,text,boolean) from public,anon,authenticated,service_role;
grant execute on function public.set_my_archer_training_course_equipment(uuid,text,boolean) to authenticated;
comment on column public.archer_training_courses.bow_type is
 'Optional bow type confirmed on the individual training course score sheet.';
comment on column public.archer_training_courses.sight_used is
 'Optional sight usage confirmed on the individual training course score sheet; null means not specified.';
commit;
