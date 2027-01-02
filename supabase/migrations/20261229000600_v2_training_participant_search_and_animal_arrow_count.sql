-- Allow the creator of a collective training to add their own Archer profile.
-- Keep the Animal Round shot sequence limited to the arrows actually released.
begin;

create or replace function public.search_my_archer_training_candidates(p_session_id uuid,p_query text)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_query text:=pg_catalog.btrim(coalesce(p_query,''));v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if pg_catalog.char_length(v_query)<2 or pg_catalog.char_length(v_query)>100 then
  return '[]'::jsonb;
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor and s.training_mode='collective') then
  raise exception 'Collective training session not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'account_id',c.account_id,'first_name',c.first_name,'last_name',c.last_name
 ) order by pg_catalog.lower(c.last_name),pg_catalog.lower(c.first_name),c.account_id),'[]'::jsonb)
 into v_result
 from (
  select u.id as account_id,pg_catalog.btrim(p.first_name) as first_name,pg_catalog.btrim(p.last_name) as last_name
  from public.user_accounts u
  join public.archer_profiles p on p.account_id=u.id
  where u.status='active'
   and pg_catalog.btrim(p.first_name)<>'' and pg_catalog.btrim(p.last_name)<>''
   and (p.first_name ilike '%'||v_query||'%' or p.last_name ilike '%'||v_query||'%')
   and not exists(select 1 from public.archer_training_participants tp where tp.session_id=p_session_id and tp.archer_account_id=u.id)
  order by pg_catalog.lower(p.last_name),pg_catalog.lower(p.first_name),u.id
  limit 50
 ) c;
 return v_result;
end;
$$;

create or replace function public.add_my_archer_training_participant_by_account(p_session_id uuid,p_archer_account_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_first text;v_last text;v_id uuid;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor and s.training_mode='collective') then
  raise exception 'Collective training session not found' using errcode='42501';
 end if;
 select pg_catalog.btrim(p.first_name),pg_catalog.btrim(p.last_name) into v_first,v_last
 from public.user_accounts u join public.archer_profiles p on p.account_id=u.id
 where u.id=p_archer_account_id and u.status='active'
  and pg_catalog.btrim(p.first_name)<>'' and pg_catalog.btrim(p.last_name)<>'';
 if v_first is null or v_last is null then raise exception 'Active Archer account not found' using errcode='P0002'; end if;
 insert into public.archer_training_participants(owner_account_id,session_id,archer_account_id,first_name,last_name,is_visitor)
 values(v_actor,p_session_id,p_archer_account_id,v_first,v_last,false) returning id into v_id;
 return v_id;
end;
$$;

create function public.trim_my_archer_training_animal_round_sequence(
 p_scorecard_id uuid,p_target_id uuid,p_marks jsonb
)
returns integer language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_deleted integer:=0;
begin
 if v_actor is null or not exists(
  select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
 ) then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(
  select 1 from public.archer_training_participant_scorecards sc
  where sc.id=p_scorecard_id and sc.owner_account_id=v_actor
 ) then
  raise exception 'Training score sheet not found' using errcode='42501';
 end if;
 if p_target_id is null or p_marks is null or pg_catalog.jsonb_typeof(p_marks)<>'array'
  or pg_catalog.jsonb_array_length(p_marks)<1 or pg_catalog.jsonb_array_length(p_marks)>3
  or exists(
   select 1 from pg_catalog.jsonb_array_elements(p_marks) m
   where m->>'target_id'<>p_target_id::text
  ) then
  raise exception 'Invalid Animal Round sequence' using errcode='22023';
 end if;
 delete from public.archer_training_participant_scorecard_shots s
 where s.scorecard_id=p_scorecard_id and s.target_id=p_target_id
  and not exists(
   select 1 from pg_catalog.jsonb_array_elements(p_marks) m
   where m->>'target_id'=s.target_id::text
    and coalesce(nullif(m->>'target_component_id',''),'')=coalesce(s.target_component_id::text,'')
    and coalesce(nullif(m->>'target_position_id',''),'')=coalesce(s.target_position_id::text,'')
    and (m->>'shot_number')::integer=s.shot_number
  );
 get diagnostics v_deleted=row_count;
 return v_deleted;
end;
$$;

revoke all on function public.search_my_archer_training_candidates(uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.add_my_archer_training_participant_by_account(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.trim_my_archer_training_animal_round_sequence(uuid,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.search_my_archer_training_candidates(uuid,text) to authenticated;
grant execute on function public.add_my_archer_training_participant_by_account(uuid,uuid) to authenticated;
grant execute on function public.trim_my_archer_training_animal_round_sequence(uuid,uuid,jsonb) to authenticated;

commit;
