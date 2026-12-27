-- Archery Manager V2
-- Automatically create one participant score sheet per participant and course.
-- A sheet is scoped to its creator-owned session and frozen course snapshot.
begin;

create table public.archer_training_participant_scorecards (
 id uuid primary key default pg_catalog.gen_random_uuid(),
 owner_account_id uuid not null references public.user_accounts(id) on delete cascade,
 session_id uuid not null references public.archer_training_sessions(id) on delete cascade,
 participant_id uuid not null references public.archer_training_participants(id) on delete cascade,
 course_id uuid not null references public.archer_training_courses(id) on delete cascade,
 status text not null default 'in_progress' check(status in ('in_progress','completed')),
 created_at timestamptz not null default pg_catalog.clock_timestamp(),
 updated_at timestamptz not null default pg_catalog.clock_timestamp(),
 constraint archer_training_participant_scorecards_unique unique(participant_id,course_id)
);
create index archer_training_participant_scorecards_owner_session_idx
 on public.archer_training_participant_scorecards(owner_account_id,session_id,created_at,id);
create trigger archer_training_participant_scorecards_set_updated_at
before update on public.archer_training_participant_scorecards
for each row execute function app_private.set_updated_at();
alter table public.archer_training_participant_scorecards enable row level security;
alter table public.archer_training_participant_scorecards force row level security;
revoke all on table public.archer_training_participant_scorecards from public,anon,authenticated,service_role;

create function app_private.create_training_participant_scorecards_for_participant()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.archer_training_participant_scorecards(owner_account_id,session_id,participant_id,course_id)
 select new.owner_account_id,new.session_id,new.id,c.id
 from public.archer_training_courses c
 where c.account_id=new.owner_account_id and c.session_id=new.session_id
 on conflict(participant_id,course_id) do nothing;
 return new;
end;
$$;
revoke all on function app_private.create_training_participant_scorecards_for_participant() from public,anon,authenticated;

create function app_private.create_training_participant_scorecards_for_course()
returns trigger language plpgsql security definer set search_path=''
as $$
begin
 insert into public.archer_training_participant_scorecards(owner_account_id,session_id,participant_id,course_id)
 select new.account_id,new.session_id,p.id,new.id
 from public.archer_training_participants p
 where p.owner_account_id=new.account_id and p.session_id=new.session_id
 on conflict(participant_id,course_id) do nothing;
 return new;
end;
$$;
revoke all on function app_private.create_training_participant_scorecards_for_course() from public,anon,authenticated;

create trigger archer_training_participants_create_scorecards
after insert on public.archer_training_participants
for each row execute function app_private.create_training_participant_scorecards_for_participant();
create trigger archer_training_courses_create_participant_scorecards
after insert on public.archer_training_courses
for each row execute function app_private.create_training_participant_scorecards_for_course();

insert into public.archer_training_participant_scorecards(owner_account_id,session_id,participant_id,course_id)
select p.owner_account_id,p.session_id,p.id,c.id
from public.archer_training_participants p
join public.archer_training_courses c on c.account_id=p.owner_account_id and c.session_id=p.session_id
on conflict(participant_id,course_id) do nothing;

create function public.get_my_archer_training_participant_scorecards(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',sc.id,'session_id',sc.session_id,'participant_id',sc.participant_id,
  'participant_first_name',p.first_name,'participant_last_name',p.last_name,
  'participant_is_visitor',p.is_visitor,'course_id',sc.course_id,
  'course_name',c.course_name,'course_order',c.course_order,'status',sc.status,
  'created_at',sc.created_at,'updated_at',sc.updated_at
 ) order by p.created_at,c.course_order,p.id),'[]'::jsonb)
 into v_result
 from public.archer_training_participant_scorecards sc
 join public.archer_training_participants p on p.id=sc.participant_id and p.owner_account_id=v_actor
 join public.archer_training_courses c on c.id=sc.course_id and c.account_id=v_actor
 where sc.owner_account_id=v_actor and sc.session_id=p_session_id;
 return v_result;
end;
$$;
revoke all on function public.get_my_archer_training_participant_scorecards(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_participant_scorecards(uuid) to authenticated;
comment on table public.archer_training_participant_scorecards is
 'One automatically generated score sheet for each participant and each course snapshot in an Archer-created training session.';
commit;
