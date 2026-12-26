-- Private arrow-by-arrow marks for a personal Archer training session.
begin;
create table public.archer_training_scorecard_shots (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 account_id uuid not null references public.user_accounts(id) on delete cascade,
 session_id uuid not null references public.archer_training_sessions(id) on delete cascade,
 target_number integer not null check(target_number between 1 and 1000),
 shot_number integer not null check(shot_number between 1 and 20),
 result text not null check(result in ('hit','miss','not_shot')),
 zone_code text,
 points integer not null default 0 check(points between 0 and 100),
 is_spot boolean not null default false,
 created_at timestamptz not null default pg_catalog.now(),
 updated_at timestamptz not null default pg_catalog.now(),
 constraint archer_training_scorecard_zone_length check(zone_code is null or pg_catalog.char_length(zone_code) between 1 and 40),
 constraint archer_training_scorecard_result_consistency check(
   (result='hit' and zone_code is not null) or
   (result in ('miss','not_shot') and zone_code is null and points=0 and not is_spot)
 ),
 constraint archer_training_scorecard_unique_arrow unique(session_id,target_number,shot_number)
);
create index archer_training_scorecard_owner_session_idx
 on public.archer_training_scorecard_shots(account_id,session_id,target_number,shot_number);
create trigger archer_training_scorecard_set_updated_at
 before update on public.archer_training_scorecard_shots
 for each row execute function app_private.set_updated_at();
alter table public.archer_training_scorecard_shots enable row level security;
alter table public.archer_training_scorecard_shots force row level security;
revoke all on public.archer_training_scorecard_shots from public,anon,authenticated,service_role;

create or replace function app_private.refresh_archer_training_score_summary(p_session_id uuid,p_account_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_total integer;v_spots integer;v_targets integer;v_arrows integer;
begin
 select coalesce(sum(s.points) filter(where s.result='hit'),0),
        count(*) filter(where s.is_spot),
        count(distinct s.target_number),
        count(*) filter(where s.result<>'not_shot')
 into v_total,v_spots,v_targets,v_arrows
 from public.archer_training_scorecard_shots s
 where s.session_id=p_session_id and s.account_id=p_account_id;
 if v_total>100000 or v_spots>10000 or v_arrows>10000 then
   raise exception 'Personal scorecard summary exceeds supported limits' using errcode='22023';
 end if;
 if v_arrows=0 then
   update public.archer_training_sessions set score_total=null,spot_count=null,targets_shot=null,arrows_shot=null
    where id=p_session_id and account_id=p_account_id;
 else
   update public.archer_training_sessions set score_total=v_total,spot_count=v_spots,
    targets_shot=greatest(v_targets,1),arrows_shot=v_arrows
    where id=p_session_id and account_id=p_account_id;
 end if;
end;
$$;
revoke all on function app_private.refresh_archer_training_score_summary(uuid,uuid) from public,anon,authenticated,service_role;

create function public.get_my_archer_training_scorecard(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;v_session uuid;v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 select s.id into v_session from public.archer_training_sessions s where s.id=$1 and s.account_id=v_actor;
 if v_session is null then raise exception 'Training session not found' using errcode='42501'; end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',m.id,'target_number',m.target_number,'shot_number',m.shot_number,
  'result',m.result,'zone_code',m.zone_code,'points',m.points,'is_spot',m.is_spot,
  'created_at',m.created_at,'updated_at',m.updated_at
 ) order by m.target_number,m.shot_number),'[]'::jsonb)
 into v_result from public.archer_training_scorecard_shots m
 where m.session_id=v_session and m.account_id=v_actor;
 return v_result;
end;
$$;
create function public.save_my_archer_training_scorecard_shot(
 p_session_id uuid,p_target_number integer,p_shot_number integer,p_result text,
 p_zone_code text default null,p_points integer default 0,p_is_spot boolean default false
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;v_id uuid;v_existing uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if p_session_id is null or p_target_number not between 1 and 1000 or p_shot_number not between 1 and 20
  or p_result not in ('hit','miss','not_shot') or p_points not between 0 and 100
  or (p_zone_code is not null and pg_catalog.char_length(pg_catalog.btrim(p_zone_code)) not between 1 and 40)
  or (p_result='hit' and (p_zone_code is null or p_points<0))
  or (p_result in ('miss','not_shot') and (p_zone_code is not null or p_points<>0 or p_is_spot)) then
  raise exception 'Invalid arrow mark' using errcode='22023';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select m.id into v_existing from public.archer_training_scorecard_shots m
 where m.session_id=p_session_id and m.target_number=p_target_number and m.shot_number=p_shot_number
 and m.account_id=v_actor;
 if v_existing is null then
  insert into public.archer_training_scorecard_shots(account_id,session_id,target_number,shot_number,result,zone_code,points,is_spot)
  values(v_actor,p_session_id,p_target_number,p_shot_number,p_result,nullif(pg_catalog.btrim(p_zone_code),''),p_points,p_is_spot)
  returning id into v_id;
 else
  update public.archer_training_scorecard_shots set result=p_result,zone_code=nullif(pg_catalog.btrim(p_zone_code),''),
   points=p_points,is_spot=p_is_spot where id=v_existing and account_id=v_actor returning id into v_id;
 end if;
 perform app_private.refresh_archer_training_score_summary(p_session_id,v_actor);
 return v_id;
end;
$$;
create function public.delete_my_archer_training_scorecard_shot(p_shot_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_status public.user_account_status;v_session uuid;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 delete from public.archer_training_scorecard_shots m where m.id=$1 and m.account_id=v_actor returning m.session_id into v_session;
 if v_session is null then raise exception 'Arrow mark not found' using errcode='42501'; end if;
 perform app_private.refresh_archer_training_score_summary(v_session,v_actor);
end;
$$;
revoke all on function public.get_my_archer_training_scorecard(uuid) from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_training_scorecard_shot(uuid,integer,integer,text,text,integer,boolean) from public,anon,authenticated,service_role;
revoke all on function public.delete_my_archer_training_scorecard_shot(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_scorecard(uuid) to authenticated;
grant execute on function public.save_my_archer_training_scorecard_shot(uuid,integer,integer,text,text,integer,boolean) to authenticated;
grant execute on function public.delete_my_archer_training_scorecard_shot(uuid) to authenticated;
commit;
