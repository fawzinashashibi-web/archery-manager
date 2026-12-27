-- Archery Manager V2: private personal Archer training journal.
-- These records belong to one personal account and are never exposed to an Organization.
begin;

create table public.archer_training_sessions (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  account_id uuid not null references public.user_accounts(id) on delete cascade,
  training_date date not null,
  title text not null check (title=pg_catalog.btrim(title) and pg_catalog.char_length(title) between 2 and 160),
  location text check (location is null or pg_catalog.char_length(location)<=240),
  duration_minutes integer check (duration_minutes is null or duration_minutes between 1 and 1440),
  notes text not null default '' check (pg_catalog.char_length(notes)<=4000),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index archer_training_sessions_owner_date_idx
  on public.archer_training_sessions(account_id,training_date desc,id);
create trigger archer_training_sessions_set_updated_at
before update on public.archer_training_sessions
for each row execute function app_private.set_updated_at();

alter table public.archer_training_sessions enable row level security;
alter table public.archer_training_sessions force row level security;
revoke all on table public.archer_training_sessions from public,anon,authenticated,service_role;

create function public.get_my_archer_training_sessions()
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
    'duration_minutes',s.duration_minutes,'notes',s.notes,'created_at',s.created_at,'updated_at',s.updated_at
  ) order by s.training_date desc,s.created_at desc,s.id), '[]'::jsonb)
  into v_result from public.archer_training_sessions s where s.account_id=v_actor;
  return v_result;
end;
$$;

create function public.save_my_archer_training_session(
  p_training_date date,p_title text,p_location text,p_duration_minutes integer,p_notes text,p_session_id uuid default null
)
returns uuid
language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid(); v_status public.user_account_status; v_id uuid;
  v_title text:=pg_catalog.btrim(coalesce(p_title,'')); v_location text:=nullif(pg_catalog.btrim(coalesce(p_location,'')),'');
  v_notes text:=coalesce(p_notes,'');
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
  if p_training_date is null or pg_catalog.char_length(v_title) not between 2 and 160
    or (v_location is not null and pg_catalog.char_length(v_location)>240)
    or (p_duration_minutes is not null and p_duration_minutes not between 1 and 1440)
    or pg_catalog.char_length(v_notes)>4000 then
    raise exception 'Invalid personal training session' using errcode='22023';
  end if;
  if p_session_id is null then
    insert into public.archer_training_sessions(account_id,training_date,title,location,duration_minutes,notes)
    values(v_actor,p_training_date,v_title,v_location,p_duration_minutes,v_notes) returning id into v_id;
  else
    update public.archer_training_sessions set training_date=p_training_date,title=v_title,
      location=v_location,duration_minutes=p_duration_minutes,notes=v_notes
    where id=p_session_id and account_id=v_actor returning id into v_id;
    if v_id is null then raise exception 'Training session not found' using errcode='42501'; end if;
  end if;
  return v_id;
end;
$$;

create function public.delete_my_archer_training_session(p_session_id uuid)
returns void
language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_status public.user_account_status; v_deleted integer;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
  if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
  delete from public.archer_training_sessions where id=p_session_id and account_id=v_actor;
  get diagnostics v_deleted=row_count;
  if v_deleted=0 then raise exception 'Training session not found' using errcode='42501'; end if;
end;
$$;

revoke all on function public.get_my_archer_training_sessions() from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_training_session(date,text,text,integer,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.delete_my_archer_training_session(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_sessions() to authenticated;
grant execute on function public.save_my_archer_training_session(date,text,text,integer,text,uuid) to authenticated;
grant execute on function public.delete_my_archer_training_session(uuid) to authenticated;

comment on table public.archer_training_sessions is
 'Private training journal owned by one personal Archer account. No Organization manager or other Archer can read these records.';
comment on function public.get_my_archer_training_sessions() is
 'Returns only the authenticated active account own personal training journal.';
comment on function public.save_my_archer_training_session(date,text,text,integer,text,uuid) is
 'Creates or updates only the authenticated active account own personal training session.';
comment on function public.delete_my_archer_training_session(uuid) is
 'Deletes only the authenticated active account own personal training session.';
commit;
