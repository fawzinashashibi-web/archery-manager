-- Keep the private training result summary in the owner-scoped session RPC.
-- The collective-mode RPC must not hide fields introduced by the earlier result migration.
begin;

create or replace function public.get_my_archer_training_sessions()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_status public.user_account_status;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',s.id,'training_date',s.training_date,'title',s.title,'location',s.location,
    'duration_minutes',s.duration_minutes,'notes',s.notes,
    'score_total',s.score_total,'spot_count',s.spot_count,
    'targets_shot',s.targets_shot,'arrows_shot',s.arrows_shot,
    'training_mode',s.training_mode,
    'created_at',s.created_at,'updated_at',s.updated_at
  ) order by s.training_date desc,s.created_at desc,s.id),'[]'::jsonb)
  into v_result
  from public.archer_training_sessions s
  where s.account_id=v_actor;
  return v_result;
end;
$$;

revoke all on function public.get_my_archer_training_sessions() from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_sessions() to authenticated;
comment on function public.get_my_archer_training_sessions() is
 'Returns only the authenticated active account own training journal, including its private result summary and individual/collective mode.';

commit;
