-- Archery Manager V2
-- V1-equivalent participant roster for Archer-created training sessions.
-- The session owner alone manages the roster; participants receive no access
-- to the owner's private journal, notes, or other sessions.
begin;

create table public.archer_training_participants (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_account_id uuid not null references public.user_accounts(id) on delete cascade,
  session_id uuid not null references public.archer_training_sessions(id) on delete cascade,
  archer_account_id uuid references public.user_accounts(id) on delete restrict,
  first_name text not null check (pg_catalog.char_length(pg_catalog.btrim(first_name)) between 1 and 100),
  last_name text not null check (pg_catalog.char_length(pg_catalog.btrim(last_name)) between 1 and 100),
  is_visitor boolean not null default false,
  status text not null default 'present' check (status in ('present','withdrawn','completed')),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint archer_training_participants_identity check (
    (is_visitor and archer_account_id is null) or
    (not is_visitor and archer_account_id is not null)
  ),
  constraint archer_training_participants_unique_archer unique(session_id,archer_account_id)
);
create index archer_training_participants_owner_session_idx
  on public.archer_training_participants(owner_account_id,session_id,created_at,id);
create trigger archer_training_participants_set_updated_at
before update on public.archer_training_participants
for each row execute function app_private.set_updated_at();

alter table public.archer_training_participants enable row level security;
alter table public.archer_training_participants force row level security;
revoke all on table public.archer_training_participants from public,anon,authenticated,service_role;

create function public.get_my_archer_training_participants(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',p.id,'session_id',p.session_id,'archer_account_id',p.archer_account_id,
  'first_name',p.first_name,'last_name',p.last_name,'is_visitor',p.is_visitor,
  'status',p.status,'created_at',p.created_at,'updated_at',p.updated_at
 ) order by p.created_at,p.id),'[]'::jsonb)
 into v_result from public.archer_training_participants p
 where p.owner_account_id=v_actor and p.session_id=p_session_id;
 return v_result;
end;
$$;

create function public.add_my_archer_training_participant_by_email(p_session_id uuid,p_email text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_target uuid; v_first text; v_last text; v_id uuid; v_email text;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 v_email:=pg_catalog.lower(pg_catalog.btrim(coalesce(p_email,'')));
 if pg_catalog.char_length(v_email) not between 5 and 254 or v_email not like '%@%.%' then
  raise exception 'Enter a valid Archer account email' using errcode='22023';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor for update) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select u.id,pg_catalog.btrim(p.first_name),pg_catalog.btrim(p.last_name)
 into v_target,v_first,v_last
 from auth.users u
 join public.user_accounts a on a.id=u.id and a.status='active'
 join public.archer_profiles p on p.account_id=u.id
 where pg_catalog.lower(u.email)=v_email
   and u.id<>v_actor
   and pg_catalog.btrim(p.first_name)<>''
   and pg_catalog.btrim(p.last_name)<>'';
 if v_target is null then raise exception 'No active Archer account matches this email' using errcode='P0002'; end if;
 insert into public.archer_training_participants(owner_account_id,session_id,archer_account_id,first_name,last_name,is_visitor)
 values(v_actor,p_session_id,v_target,v_first,v_last,false)
 returning id into v_id;
 return v_id;
end;
$$;

create function public.add_my_archer_training_visitor(p_session_id uuid,p_first_name text,p_last_name text)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_first text:=pg_catalog.btrim(coalesce(p_first_name,'')); v_last text:=pg_catalog.btrim(coalesce(p_last_name,'')); v_id uuid;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if pg_catalog.char_length(v_first) not between 1 and 100 or pg_catalog.char_length(v_last) not between 1 and 100 then
  raise exception 'Visitor first and last names are required' using errcode='22023';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor for update) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 insert into public.archer_training_participants(owner_account_id,session_id,first_name,last_name,is_visitor)
 values(v_actor,p_session_id,v_first,v_last,true) returning id into v_id;
 return v_id;
end;
$$;

create function public.remove_my_archer_training_participant(p_participant_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_deleted integer;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 delete from public.archer_training_participants
 where id=p_participant_id and owner_account_id=v_actor;
 get diagnostics v_deleted=row_count;
 if v_deleted=0 then raise exception 'Training participant not found' using errcode='42501'; end if;
end;
$$;

revoke all on function public.get_my_archer_training_participants(uuid) from public,anon,authenticated,service_role;
revoke all on function public.add_my_archer_training_participant_by_email(uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.add_my_archer_training_visitor(uuid,text,text) from public,anon,authenticated,service_role;
revoke all on function public.remove_my_archer_training_participant(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_participants(uuid) to authenticated;
grant execute on function public.add_my_archer_training_participant_by_email(uuid,text) to authenticated;
grant execute on function public.add_my_archer_training_visitor(uuid,text,text) to authenticated;
grant execute on function public.remove_my_archer_training_participant(uuid) to authenticated;

comment on table public.archer_training_participants is
 'Participant roster for an Archer-owned training session. The roster is private to its creator; visitor records are temporary and do not create Archer accounts.';
commit;
