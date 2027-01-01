-- Ensure every individual training session has its creator as a participant,
-- even when the optional Archer profile name has not yet been completed.
begin;

create or replace function public.ensure_my_archer_training_self_participant(p_session_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_first text;
 v_last text;
 v_id uuid;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor and s.training_mode='individual') then
  raise exception 'Individual training session not found' using errcode='42501';
 end if;

 select
  coalesce(nullif(pg_catalog.btrim(p.first_name),''),nullif(pg_catalog.btrim(u.raw_user_meta_data->>'first_name'),''),'Archer'),
  coalesce(nullif(pg_catalog.btrim(p.last_name),''),nullif(pg_catalog.btrim(u.raw_user_meta_data->>'last_name'),''),'Utilisateur')
 into v_first,v_last
 from auth.users u
 left join public.archer_profiles p on p.account_id=u.id
 where u.id=v_actor;

 if v_first is null or v_last is null then
  raise exception 'The Archer account identity could not be resolved' using errcode='23514';
 end if;

 insert into public.archer_training_participants(owner_account_id,session_id,archer_account_id,first_name,last_name,is_visitor)
 values(v_actor,p_session_id,v_actor,v_first,v_last,false)
 on conflict(session_id,archer_account_id) do update
 set first_name=excluded.first_name,last_name=excluded.last_name
 returning id into v_id;
 return v_id;
end;
$$;

revoke all on function public.ensure_my_archer_training_self_participant(uuid) from public,anon,authenticated,service_role;
grant execute on function public.ensure_my_archer_training_self_participant(uuid) to authenticated;

-- Repair sessions created before the self-participant safeguard was reliable.
insert into public.archer_training_participants(owner_account_id,session_id,archer_account_id,first_name,last_name,is_visitor)
select s.account_id,s.id,s.account_id,
 coalesce(nullif(pg_catalog.btrim(p.first_name),''),nullif(pg_catalog.btrim(u.raw_user_meta_data->>'first_name'),''),'Archer'),
 coalesce(nullif(pg_catalog.btrim(p.last_name),''),nullif(pg_catalog.btrim(u.raw_user_meta_data->>'last_name'),''),'Utilisateur'),
 false
from public.archer_training_sessions s
join auth.users u on u.id=s.account_id
left join public.archer_profiles p on p.account_id=s.account_id
where s.training_mode='individual'
on conflict(session_id,archer_account_id) do nothing;

commit;
