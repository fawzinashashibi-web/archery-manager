-- Persist the V1-equivalent course composition as an immutable snapshot per activity.
-- A course is defined for a specific session/competition occurrence; later activities
-- may reuse its name or source template but always receive their own snapshot.
begin;

create table public.archer_training_courses (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  account_id uuid not null references public.user_accounts(id) on delete cascade,
  session_id uuid not null references public.archer_training_sessions(id) on delete cascade,
  course_order integer not null check (course_order between 1 and 100),
  course_name text not null check (course_name=pg_catalog.btrim(course_name) and pg_catalog.char_length(course_name) between 1 and 160),
  configuration_snapshot jsonb not null,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint archer_training_courses_session_order unique(session_id,course_order),
  constraint archer_training_courses_snapshot_object check (pg_catalog.jsonb_typeof(configuration_snapshot)='object'),
  constraint archer_training_courses_snapshot_size check (pg_catalog.pg_column_size(configuration_snapshot)<=1048576)
);
create index archer_training_courses_owner_session_idx
  on public.archer_training_courses(account_id,session_id,course_order);
alter table public.archer_training_courses enable row level security;
alter table public.archer_training_courses force row level security;
revoke all on table public.archer_training_courses from public,anon,authenticated,service_role;

create function public.get_my_archer_training_courses(p_session_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid(); v_status public.user_account_status; v_result jsonb;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
  'id',c.id,'session_id',c.session_id,'course_order',c.course_order,'course_name',c.course_name,
  'configuration_snapshot',c.configuration_snapshot,'created_at',c.created_at
 ) order by c.course_order,c.id),'[]'::jsonb)
 into v_result from public.archer_training_courses c
 where c.session_id=p_session_id and c.account_id=v_actor;
 return v_result;
end;
$$;

create function public.save_my_archer_training_course(
 p_session_id uuid,p_course_order integer,p_course_name text,p_configuration_snapshot jsonb
)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
 v_actor uuid:=auth.uid(); v_status public.user_account_status; v_id uuid;
 v_name text:=pg_catalog.btrim(coalesce(p_course_name,''));
 v_targets jsonb; v_ruleset jsonb; v_formats jsonb; v_categories jsonb;
 v_format_id text; v_category_id text;
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 select ua.status into v_status from public.user_accounts ua where ua.id=v_actor;
 if not found or v_status<>'active' then raise exception 'An active personal account is required' using errcode='42501'; end if;
 if p_session_id is null or p_course_order not between 1 and 100
  or pg_catalog.char_length(v_name) not between 1 and 160
  or p_configuration_snapshot is null
  or pg_catalog.jsonb_typeof(p_configuration_snapshot)<>'object'
  or pg_catalog.pg_column_size(p_configuration_snapshot)>1048576
  or pg_catalog.jsonb_typeof(p_configuration_snapshot->'course')<>'object'
  or pg_catalog.jsonb_typeof(p_configuration_snapshot->'targets')<>'array'
  or pg_catalog.jsonb_array_length(p_configuration_snapshot->'targets') not between 1 and 1000
  or pg_catalog.jsonb_typeof(p_configuration_snapshot->'rulesetSnapshot')<>'object'
  or pg_catalog.jsonb_typeof(p_configuration_snapshot->'rulesetSnapshot'->'configuration')<>'object' then
  raise exception 'Invalid V1 course configuration snapshot' using errcode='22023';
 end if;
 if not exists(select 1 from public.archer_training_sessions s where s.id=p_session_id and s.account_id=v_actor for update) then
  raise exception 'Training session not found' using errcode='42501';
 end if;
 v_targets:=p_configuration_snapshot->'targets';
 v_ruleset:=p_configuration_snapshot->'rulesetSnapshot'->'configuration';
 v_formats:=v_ruleset->'shootingFormats';
 v_categories:=v_ruleset->'categories';
 v_format_id:=p_configuration_snapshot->'course'->>'shootingFormatId';
 v_category_id:=p_configuration_snapshot->'course'->>'scoringCategoryId';
 if v_format_id is null or pg_catalog.jsonb_typeof(v_formats)<>'array'
  or not exists(select 1 from pg_catalog.jsonb_array_elements(v_formats) f where f->>'id'=v_format_id)
  or (v_category_id is not null and (
    pg_catalog.jsonb_typeof(v_categories)<>'array'
    or not exists(select 1 from pg_catalog.jsonb_array_elements(v_categories) c where c->>'id'=v_category_id)
  )) then
  raise exception 'The selected shooting format or scoring category is missing from the frozen ruleset' using errcode='22023';
 end if;
 if exists(
  select 1 from pg_catalog.jsonb_array_elements(v_targets) t
  where pg_catalog.jsonb_typeof(t)<>'object'
   or pg_catalog.jsonb_typeof(t->'target')<>'object'
   or coalesce(t->'target'->>'id','')=''
   or coalesce(t->'target'->>'number','')=''
   or coalesce(t->'target'->>'kind','') not in ('simple','composite')
 ) then
  raise exception 'A target in the course snapshot is incomplete' using errcode='22023';
 end if;
 if (select count(distinct t->'target'->>'id') from pg_catalog.jsonb_array_elements(v_targets) t)
    <>pg_catalog.jsonb_array_length(v_targets) then
  raise exception 'Target identifiers must be unique within a course snapshot' using errcode='22023';
 end if;
 if exists(select 1 from public.archer_training_courses c where c.session_id=p_session_id and c.course_order=p_course_order and c.account_id=v_actor) then
  raise exception 'A course already exists at this order; create a new course order instead of replacing its historical snapshot' using errcode='23505';
 end if;
 insert into public.archer_training_courses(account_id,session_id,course_order,course_name,configuration_snapshot)
 values(v_actor,p_session_id,p_course_order,v_name,p_configuration_snapshot)
 returning id into v_id;
 return v_id;
end;
$$;

revoke all on function public.get_my_archer_training_courses(uuid) from public,anon,authenticated,service_role;
revoke all on function public.save_my_archer_training_course(uuid,integer,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_courses(uuid) to authenticated;
grant execute on function public.save_my_archer_training_course(uuid,integer,text,jsonb) to authenticated;

comment on table public.archer_training_courses is
 'Private immutable per-session course snapshots using the V1 ActivityCourseSnapshot domain structure. A course composition may differ between activities.';
comment on function public.save_my_archer_training_course(uuid,integer,text,jsonb) is
 'Stores one immutable V1-equivalent course snapshot for an owned personal session. Reuse requires a new activity-specific snapshot.';
commit;
