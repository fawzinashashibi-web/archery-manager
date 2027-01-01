-- Personal Archer training result summaries. Kept private with their owning session.
begin;
alter table public.archer_training_sessions
  add column score_total integer,
  add column spot_count integer,
  add column targets_shot integer,
  add column arrows_shot integer,
  add constraint archer_training_score_total_range check (score_total is null or score_total between 0 and 100000),
  add constraint archer_training_spot_count_range check (spot_count is null or spot_count between 0 and 10000),
  add constraint archer_training_targets_shot_range check (targets_shot is null or targets_shot between 1 and 1000),
  add constraint archer_training_arrows_shot_range check (arrows_shot is null or arrows_shot between 1 and 10000),
  add constraint archer_training_spots_not_above_arrows check (spot_count is null or arrows_shot is null or spot_count<=arrows_shot),
  add constraint archer_training_result_fields_coherent check (
    score_total is not null or (spot_count is null and targets_shot is null and arrows_shot is null)
  );

create or replace function public.get_my_archer_training_sessions()
returns jsonb
language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_status public.user_account_status; v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',s.id,'training_date',s.training_date,'title',s.title,'location',s.location,
    'duration_minutes',s.duration_minutes,'notes',s.notes,'score_total',s.score_total,
    'spot_count',s.spot_count,'targets_shot',s.targets_shot,'arrows_shot',s.arrows_shot,
    'created_at',s.created_at,'updated_at',s.updated_at
  ) order by s.training_date desc,s.created_at desc,s.id), '[]'::jsonb)
  into v_result from public.archer_training_sessions s where s.account_id=v_actor;
  return v_result;
end;
$$;

create function public.save_my_archer_training_result(
 p_session_id uuid,p_score_total integer,p_spot_count integer default null,
 p_targets_shot integer default null,p_arrows_shot integer default null
)
returns void
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_status public.user_account_status; v_session_id uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if p_session_id is null or (
   p_score_total is not null and p_score_total not between 0 and 100000
 ) or (p_spot_count is not null and p_spot_count not between 0 and 10000)
   or (p_targets_shot is not null and p_targets_shot not between 1 and 1000)
   or (p_arrows_shot is not null and p_arrows_shot not between 1 and 10000)
   or (p_spot_count is not null and p_arrows_shot is not null and p_spot_count>p_arrows_shot)
   or (p_score_total is null and (p_spot_count is not null or p_targets_shot is not null or p_arrows_shot is not null)) then
   raise exception 'Invalid personal training result' using errcode='22023';
 end if;
 select s.id into v_session_id from public.archer_training_sessions s
 where s.id=p_session_id and s.account_id=v_actor for update;
 if v_session_id is null then raise exception 'Training session not found' using errcode='42501'; end if;
 update public.archer_training_sessions set score_total=p_score_total,spot_count=p_spot_count,
   targets_shot=p_targets_shot,arrows_shot=p_arrows_shot where id=v_session_id;
end;
$$;
revoke all on function public.get_my_archer_training_sessions() from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_training_result(uuid,integer,integer,integer,integer) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_sessions() to authenticated;
grant execute on function public.save_my_archer_training_result(uuid,integer,integer,integer,integer) to authenticated;
comment on function public.save_my_archer_training_result(uuid,integer,integer,integer,integer) is
 'Stores or clears a score summary only on a training session owned by the authenticated active Archer account.';
commit;
