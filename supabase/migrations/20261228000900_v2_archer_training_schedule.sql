-- Preserve the V1 planned start/end timestamps for every personal training mode.
-- Planned end and actual closure are deliberately distinct lifecycle fields.
begin;
alter table public.archer_training_sessions
  add column planned_start_at timestamp without time zone,
  add column planned_end_at timestamp without time zone,
  add column actual_end_at timestamptz;

create or replace function public.get_my_archer_training_sessions()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',s.id,'training_date',s.training_date,'planned_start_at',s.planned_start_at,
  'planned_end_at',s.planned_end_at,'actual_end_at',s.actual_end_at,
  'title',s.title,'location',s.location,'duration_minutes',s.duration_minutes,'notes',s.notes,
  'training_mode',s.training_mode,'created_at',s.created_at,'updated_at',s.updated_at,
  'score_total',r.score_total,'spot_count',r.spot_count,'targets_shot',r.targets_shot,'arrows_shot',r.arrows_shot
 ) order by s.training_date desc,s.created_at desc,s.id),'[]'::jsonb)
 into v_result from public.archer_training_sessions s
 left join public.archer_training_results r on r.session_id=s.id and r.account_id=s.account_id
 where s.account_id=v_actor;
 return v_result;
end;
$$;

create function public.save_my_archer_training_session_with_schedule(
 p_training_date date,p_title text,p_location text,p_duration_minutes integer,p_notes text,
 p_session_id uuid,p_starts_at timestamp without time zone,p_ends_at timestamp without time zone default null
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_id uuid;
begin
 if p_starts_at is null or p_starts_at::date<>p_training_date
   or (p_ends_at is not null and p_ends_at<p_starts_at) then
  raise exception 'Invalid planned training schedule' using errcode='22023';
 end if;
 v_id:=public.save_my_archer_training_session(p_training_date,p_title,p_location,p_duration_minutes,p_notes,p_session_id);
 update public.archer_training_sessions
 set planned_start_at=p_starts_at,planned_end_at=p_ends_at
 where id=v_id and account_id=auth.uid();
 if not found then raise exception 'Training session not found' using errcode='42501'; end if;
 return v_id;
end;
$$;

revoke all on function public.get_my_archer_training_sessions() from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_sessions() to authenticated;
revoke all on function public.save_my_archer_training_session_with_schedule(date,text,text,integer,text,uuid,timestamp without time zone,timestamp without time zone) from public,anon,authenticated,service_role;
grant execute on function public.save_my_archer_training_session_with_schedule(date,text,text,integer,text,uuid,timestamp without time zone,timestamp without time zone) to authenticated;
comment on column public.archer_training_sessions.planned_start_at is 'Planned local wall-clock start of the training session; separate from actual closure.';
comment on column public.archer_training_sessions.planned_end_at is 'Planned local wall-clock end of the training session; may differ from actual closure.';
comment on column public.archer_training_sessions.actual_end_at is 'Actual session closure instant in UTC; used for post-training retention, never inferred from planned end.';
commit;
