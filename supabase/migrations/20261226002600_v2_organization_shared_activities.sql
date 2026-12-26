-- Archery Manager V2
-- First Organization operations slice: shared calendar activities.
-- This calendar contains only Organization-created group activities. It never
-- reads or exposes an Archer's private training sessions or score sheets.
begin;

create table public.organization_activities (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  activity_type text not null check (activity_type in ('organization_training','competition','event')),
  title text not null check (title=pg_catalog.btrim(title) and pg_catalog.char_length(title) between 2 and 160),
  description text not null default '' check (pg_catalog.char_length(description)<=4000),
  location text check (location is null or pg_catalog.char_length(location)<=240),
  starts_at timestamp without time zone not null,
  ends_at timestamp without time zone not null,
  time_zone text not null default 'Europe/Paris' check (pg_catalog.char_length(time_zone) between 1 and 64),
  status text not null default 'scheduled' check (status in ('scheduled','cancelled')),
  created_by_account_id uuid not null references public.user_accounts(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  cancelled_at timestamptz,
  cancelled_by_account_id uuid references public.user_accounts(id) on delete restrict,
  constraint organization_activities_time_order check (ends_at>starts_at),
  constraint organization_activities_cancellation_state check (
    (status='scheduled' and cancelled_at is null and cancelled_by_account_id is null)
    or (status='cancelled' and cancelled_at is not null and cancelled_by_account_id is not null)
  )
);
create index organization_activities_calendar_idx
  on public.organization_activities(organization_id,starts_at asc,id);
create index organization_activities_creator_idx
  on public.organization_activities(created_by_account_id,created_at desc);
create trigger organization_activities_set_updated_at
before update on public.organization_activities
for each row execute function app_private.set_updated_at();

alter table public.organization_activities enable row level security;
alter table public.organization_activities force row level security;
revoke all on table public.organization_activities from public,anon,authenticated,service_role;

create function public.get_organization_activities(p_organization_id uuid)
returns table (
  activity_id uuid,
  activity_type text,
  title text,
  description text,
  location text,
  starts_at timestamp without time zone,
  ends_at timestamp without time zone,
  time_zone text,
  status text,
  created_by_account_id uuid,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid:=auth.uid();
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active')
    or not app_private.has_organization_member_space_access(p_organization_id,v_actor) then
    raise exception 'Active Organization membership and space access are required' using errcode='42501';
  end if;
  return query
    select a.id,a.activity_type,a.title,a.description,a.location,a.starts_at,a.ends_at,
      a.time_zone,a.status,a.created_by_account_id,a.created_at
    from public.organization_activities a
    where a.organization_id=p_organization_id
    order by a.starts_at asc,a.created_at asc;
end;
$$;

create function public.create_organization_activity(
  p_organization_id uuid,
  p_activity_type text,
  p_title text,
  p_description text,
  p_location text,
  p_starts_at timestamp without time zone,
  p_ends_at timestamp without time zone
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid:=auth.uid();
  v_id uuid;
  v_title text:=pg_catalog.btrim(coalesce(p_title,''));
  v_description text:=coalesce(p_description,'');
  v_location text:=nullif(pg_catalog.btrim(coalesce(p_location,'')),'');
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if p_activity_type not in ('organization_training','competition','event')
    or pg_catalog.char_length(v_title) not between 2 and 160
    or pg_catalog.char_length(v_description)>4000
    or (v_location is not null and pg_catalog.char_length(v_location)>240)
    or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at then
    raise exception 'Invalid Organization activity details' using errcode='22023';
  end if;
  if not exists(select 1 from public.organizations o where o.id=p_organization_id and o.verification_status='verified') then
    raise exception 'Only a verified Organization can publish activities' using errcode='42501';
  end if;
  if not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the President or a Vice-President with active presidential delegation can publish Organization activities' using errcode='42501';
  end if;

  insert into public.organization_activities(
    organization_id,activity_type,title,description,location,starts_at,ends_at,created_by_account_id
  ) values (
    p_organization_id,p_activity_type,v_title,v_description,v_location,p_starts_at,p_ends_at,v_actor
  ) returning id into v_id;

  perform app_private.write_audit_event(
    v_actor,'organization.activity.created','organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('activity_id',v_id,'activity_type',p_activity_type,'starts_at',p_starts_at),null
  );
  return v_id;
end;
$$;

create function public.cancel_organization_activity(
  p_organization_id uuid,
  p_activity_id uuid,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid:=auth.uid();
  v_reason text:=pg_catalog.btrim(coalesce(p_reason,''));
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if pg_catalog.char_length(v_reason) not between 3 and 500 then
    raise exception 'A cancellation reason of 3 to 500 characters is required' using errcode='22023';
  end if;
  if not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Only the President or a Vice-President with active presidential delegation can cancel Organization activities' using errcode='42501';
  end if;
  update public.organization_activities
  set status='cancelled',cancelled_at=pg_catalog.clock_timestamp(),cancelled_by_account_id=v_actor
  where id=p_activity_id and organization_id=p_organization_id and status='scheduled';
  if not found then
    raise exception 'Scheduled Organization activity not found' using errcode='P0002';
  end if;
  perform app_private.write_audit_event(
    v_actor,'organization.activity.cancelled','organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('activity_id',p_activity_id,'reason',v_reason),null
  );
end;
$$;

revoke all on function public.get_organization_activities(uuid) from public,anon,authenticated,service_role;
revoke all on function public.create_organization_activity(uuid,text,text,text,text,timestamp without time zone,timestamp without time zone) from public,anon,authenticated,service_role;
revoke all on function public.cancel_organization_activity(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_activities(uuid) to authenticated;
grant execute on function public.create_organization_activity(uuid,text,text,text,text,timestamp without time zone,timestamp without time zone) to authenticated;
grant execute on function public.cancel_organization_activity(uuid,uuid,text) to authenticated;

comment on table public.organization_activities is
  'Shared Organization calendar. Records are Organization-created group activities only; personal Archer trainings, personal score sheets and analyses are stored separately and are never exposed here.';
comment on column public.organization_activities.time_zone is
  'IANA time-zone identifier used to interpret the local wall-clock timestamps; initially Europe/Paris.';
comment on function public.get_organization_activities(uuid) is
  'Lists shared activities only for an active account with effective membership and space access in the requested Organization.';
comment on function public.create_organization_activity(uuid,text,text,text,text,timestamp without time zone,timestamp without time zone) is
  'Creates a shared Organization activity. Restricted to the President or a Vice-President with active presidential delegation; the Organization must be verified.';
comment on function public.cancel_organization_activity(uuid,uuid,text) is
  'Cancels a scheduled Organization activity with an audit reason; restricted to presidential authority.';

commit;
