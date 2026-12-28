-- Ensure an individual training session has its creator as its sole participant.
begin;
create function public.ensure_my_archer_training_self_participant(p_session_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_first text; v_last text; v_id uuid;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor and s.training_mode='individual') then
  raise exception 'Individual training session not found' using errcode='42501';
 end if;
 select pg_catalog.btrim(p.first_name),pg_catalog.btrim(p.last_name)
 into v_first,v_last from public.archer_profiles p where p.account_id=v_actor;
 if pg_catalog.coalesce(v_first,'')='' or pg_catalog.coalesce(v_last,'')='' then
  raise exception 'Complete the Archer profile name before creating the participant record' using errcode='23514';
 end if;
 insert into public.archer_training_participants(owner_account_id,session_id,archer_account_id,first_name,last_name,is_visitor)
 values(v_actor,p_session_id,v_actor,v_first,v_last,false)
 on conflict(session_id,archer_account_id) do update set first_name=excluded.first_name,last_name=excluded.last_name
 returning id into v_id;
 return v_id;
end;
$$;
revoke all on function public.ensure_my_archer_training_self_participant(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ensure_my_archer_training_self_participant(uuid) to authenticated;
commit;
