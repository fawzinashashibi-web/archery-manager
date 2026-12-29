-- Archery Manager V2
-- Share completed collective-training scorecards with participants as immutable personal activity copies.
begin;

create table public.archer_training_scorecard_share_offers (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_account_id uuid not null references public.user_accounts(id) on delete restrict,
  recipient_account_id uuid not null references public.user_accounts(id) on delete restrict,
  scorecard_id uuid not null references public.archer_training_participant_scorecards(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  payload jsonb not null check (pg_catalog.jsonb_typeof(payload) = 'object'
    and pg_catalog.octet_length(payload::text) <= 1048576),
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint archer_training_scorecard_share_offer_unique unique(scorecard_id,recipient_account_id)
);
create index archer_training_scorecard_share_offer_recipient_idx
  on public.archer_training_scorecard_share_offers(recipient_account_id,created_at desc);
create trigger archer_training_scorecard_share_offer_set_updated_at
before update on public.archer_training_scorecard_share_offers
for each row execute function app_private.set_updated_at();

create table public.archer_activity_scorecard_copies (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  owner_account_id uuid not null references public.user_accounts(id) on delete restrict,
  source_offer_id uuid not null unique,
  payload jsonb not null check (pg_catalog.jsonb_typeof(payload) = 'object'
    and pg_catalog.octet_length(payload::text) <= 1048576),
  created_at timestamptz not null default pg_catalog.clock_timestamp()
);
create index archer_activity_scorecard_copies_owner_idx
  on public.archer_activity_scorecard_copies(owner_account_id,created_at desc);

alter table public.archer_training_scorecard_share_offers enable row level security;
alter table public.archer_training_scorecard_share_offers force row level security;
alter table public.archer_activity_scorecard_copies enable row level security;
alter table public.archer_activity_scorecard_copies force row level security;
revoke all on public.archer_training_scorecard_share_offers,
  public.archer_activity_scorecard_copies from public,anon,authenticated,service_role;

create function public.offer_my_archer_training_participant_scorecard(p_scorecard_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_scorecard public.archer_training_participant_scorecards%rowtype;
  v_participant public.archer_training_participants%rowtype;
  v_course public.archer_training_courses%rowtype;
  v_session public.archer_training_sessions%rowtype;
  v_payload jsonb;
  v_offer_id uuid;
  v_existing_status text;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select * into v_scorecard from public.archer_training_participant_scorecards
  where id=p_scorecard_id and owner_account_id=v_actor for update;
  if not found then raise exception 'Training score sheet not found' using errcode='42501'; end if;
  if v_scorecard.status<>'completed' then
    raise exception 'Only completed score sheets can be shared' using errcode='22023';
  end if;
  select * into v_participant from public.archer_training_participants
  where id=v_scorecard.participant_id and owner_account_id=v_actor;
  if not found or v_participant.archer_account_id is null or v_participant.archer_account_id=v_actor
     or v_participant.status='withdrawn'
     or not exists(select 1 from public.user_accounts recipient where recipient.id=v_participant.archer_account_id and recipient.status='active') then
    raise exception 'This participant cannot receive this score sheet' using errcode='42501';
  end if;
  select * into v_course from public.archer_training_courses
  where id=v_scorecard.course_id and account_id=v_actor;
  select * into v_session from public.archer_training_sessions
  where id=v_scorecard.session_id and account_id=v_actor;
  if not found or v_course.id is null then raise exception 'Training course not found' using errcode='42501'; end if;
  if v_session.training_mode<>'collective' then
    raise exception 'Only collective-training score sheets can be offered to another Archer' using errcode='22023';
  end if;

  select pg_catalog.jsonb_build_object(
    'session',pg_catalog.jsonb_build_object(
      'title',v_session.title,'training_date',v_session.training_date,
      'location',v_session.location,'planned_start_at',v_session.planned_start_at,
      'planned_end_at',v_session.planned_end_at
    ),
    'course',pg_catalog.jsonb_build_object(
      'id',v_course.id,'name',v_course.course_name,
      'configuration_snapshot',v_course.configuration_snapshot
    ),
    'participant',pg_catalog.jsonb_build_object(
      'first_name',v_participant.first_name,'last_name',v_participant.last_name
    ),
    'equipment',pg_catalog.jsonb_build_object(
      'bow_type',v_scorecard.bow_type,'sight_used',v_scorecard.sight_used,
      'equipment_confirmed_at',v_scorecard.equipment_confirmed_at
    ),
    'scorecard',pg_catalog.jsonb_build_object(
      'id',v_scorecard.id,'status',v_scorecard.status,
      'validated_target_count',v_scorecard.validated_target_count,
      'created_at',v_scorecard.created_at,'completed_at',v_scorecard.updated_at
    ),
    'arrows',coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'id',m.id,'target_number',m.target_number,'target_id',m.target_id,
        'target_component_id',m.target_component_id,'target_position_id',m.target_position_id,
        'shot_number',m.shot_number,'result',m.result,'hit_zone_id',m.hit_zone_id,
        'zone_code',m.zone_code,'is_spot',m.is_spot,'created_at',m.created_at
      ) order by m.target_number,m.target_id,m.target_component_id,m.target_position_id,m.shot_number)
      from public.archer_training_participant_scorecard_shots m where m.scorecard_id=v_scorecard.id
    ),'[]'::jsonb)
  ) into v_payload;

  select id,status into v_offer_id,v_existing_status
  from public.archer_training_scorecard_share_offers
  where scorecard_id=p_scorecard_id and recipient_account_id=v_participant.archer_account_id
  for update;
  if v_offer_id is not null and v_existing_status='pending' then return v_offer_id; end if;
  if v_offer_id is not null and v_existing_status='accepted' then
    raise exception 'This score sheet has already been added to the participant activities' using errcode='22023';
  end if;
  if v_offer_id is null then
    insert into public.archer_training_scorecard_share_offers(
      owner_account_id,recipient_account_id,scorecard_id,payload
    ) values(v_actor,v_participant.archer_account_id,p_scorecard_id,v_payload)
    returning id into v_offer_id;
  else
    update public.archer_training_scorecard_share_offers
    set status='pending',payload=v_payload,updated_at=pg_catalog.clock_timestamp()
    where id=v_offer_id;
  end if;
  insert into public.user_notifications(
    recipient_account_id,notification_type,title,body,resource_type,resource_id,metadata
  ) values(
    v_participant.archer_account_id,
    'training.scorecard_share_offered',
    'Une fiche de marque vous est proposée',
    'Un marqueur vous propose une fiche de marque d’entraînement. Vous pouvez l’ajouter à vos Activités, la télécharger en PDF ou l’imprimer.',
    'archer_training_scorecard_share_offer',v_offer_id,
    pg_catalog.jsonb_build_object(
      'session_title',v_session.title,'course_name',v_course.course_name,
      'participant_name',v_participant.first_name||' '||v_participant.last_name
    )
  );
  return v_offer_id;
end;
$$;

create function public.get_my_archer_training_scorecard_share_offers(p_session_id uuid)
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
    'id',o.id,'scorecard_id',o.scorecard_id,'recipient_account_id',o.recipient_account_id,
    'status',o.status,'created_at',o.created_at
  ) order by o.created_at desc),'[]'::jsonb)
  into v_result
  from public.archer_training_scorecard_share_offers o
  join public.archer_training_participant_scorecards sc on sc.id=o.scorecard_id
  where o.owner_account_id=v_actor and sc.session_id=p_session_id;
  return v_result;
end;
$$;

create function public.get_my_archer_training_scorecard_share_offer(p_offer_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_offer public.archer_training_scorecard_share_offers%rowtype;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select * into v_offer from public.archer_training_scorecard_share_offers
  where id=p_offer_id and recipient_account_id=v_actor;
  if not found then raise exception 'Shared score sheet not found' using errcode='42501'; end if;
  return pg_catalog.jsonb_build_object(
    'id',v_offer.id,'status',v_offer.status,'payload',v_offer.payload,
    'created_at',v_offer.created_at
  );
end;
$$;

create function public.accept_my_archer_training_scorecard_share_offer(p_offer_id uuid)
returns uuid language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_offer public.archer_training_scorecard_share_offers%rowtype;v_copy_id uuid;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select * into v_offer from public.archer_training_scorecard_share_offers
  where id=p_offer_id and recipient_account_id=v_actor for update;
  if not found then raise exception 'Shared score sheet not found' using errcode='42501'; end if;
  if v_offer.status='declined' then raise exception 'This offer has been declined' using errcode='22023'; end if;
  insert into public.archer_activity_scorecard_copies(owner_account_id,source_offer_id,payload)
  values(v_actor,v_offer.id,v_offer.payload)
  on conflict(source_offer_id) do nothing
  returning id into v_copy_id;
  if v_copy_id is null then
    select id into v_copy_id from public.archer_activity_scorecard_copies
    where source_offer_id=v_offer.id and owner_account_id=v_actor;
  end if;
  update public.archer_training_scorecard_share_offers
  set status='accepted',updated_at=pg_catalog.clock_timestamp() where id=v_offer.id;
  update public.user_notifications set read_at=coalesce(read_at,pg_catalog.clock_timestamp())
  where recipient_account_id=v_actor and resource_type='archer_training_scorecard_share_offer' and resource_id=v_offer.id;
  return v_copy_id;
end;
$$;

create function public.decline_my_archer_training_scorecard_share_offer(p_offer_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_updated integer;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  update public.archer_training_scorecard_share_offers
  set status='declined',updated_at=pg_catalog.clock_timestamp()
  where id=p_offer_id and recipient_account_id=v_actor and status='pending';
  get diagnostics v_updated=row_count;
  if v_updated=0 then raise exception 'Pending shared score sheet not found' using errcode='42501'; end if;
  update public.user_notifications set read_at=coalesce(read_at,pg_catalog.clock_timestamp())
  where recipient_account_id=v_actor and resource_type='archer_training_scorecard_share_offer' and resource_id=p_offer_id;
end;
$$;

create function public.get_my_archer_activity_scorecard_copies()
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_result jsonb;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'id',c.id,'created_at',c.created_at,
    'session_title',c.payload->'session'->>'title',
    'training_date',c.payload->'session'->>'training_date',
    'course_name',c.payload->'course'->>'name',
    'participant_name',c.payload->'participant'->>'first_name'||' '||c.payload->'participant'->>'last_name'
  ) order by c.created_at desc),'[]'::jsonb)
  into v_result from public.archer_activity_scorecard_copies c where c.owner_account_id=v_actor;
  return v_result;
end;
$$;

create function public.get_my_archer_activity_scorecard_copy(p_copy_id uuid)
returns jsonb language plpgsql stable security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_copy public.archer_activity_scorecard_copies%rowtype;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  select * into v_copy from public.archer_activity_scorecard_copies
  where id=p_copy_id and owner_account_id=v_actor;
  if not found then raise exception 'Activity score sheet not found' using errcode='42501'; end if;
  return pg_catalog.jsonb_build_object('id',v_copy.id,'payload',v_copy.payload,'created_at',v_copy.created_at);
end;
$$;

create function public.delete_my_archer_activity_scorecard_copy(p_copy_id uuid)
returns void language plpgsql security definer set search_path=''
as $$
declare v_actor uuid:=auth.uid();v_deleted integer;
begin
  if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  delete from public.archer_activity_scorecard_copies
  where id=p_copy_id and owner_account_id=v_actor;
  get diagnostics v_deleted=row_count;
  if v_deleted=0 then raise exception 'Activity score sheet not found' using errcode='42501'; end if;
end;
$$;

revoke all on function public.offer_my_archer_training_participant_scorecard(uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_my_archer_training_scorecard_share_offers(uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_my_archer_training_scorecard_share_offer(uuid) from public,anon,authenticated,service_role;
revoke all on function public.accept_my_archer_training_scorecard_share_offer(uuid) from public,anon,authenticated,service_role;
revoke all on function public.decline_my_archer_training_scorecard_share_offer(uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_my_archer_activity_scorecard_copies() from public,anon,authenticated,service_role;
revoke all on function public.get_my_archer_activity_scorecard_copy(uuid) from public,anon,authenticated,service_role;
revoke all on function public.delete_my_archer_activity_scorecard_copy(uuid) from public,anon,authenticated,service_role;
grant execute on function public.offer_my_archer_training_participant_scorecard(uuid) to authenticated;
grant execute on function public.get_my_archer_training_scorecard_share_offers(uuid) to authenticated;
grant execute on function public.get_my_archer_training_scorecard_share_offer(uuid) to authenticated;
grant execute on function public.accept_my_archer_training_scorecard_share_offer(uuid) to authenticated;
grant execute on function public.decline_my_archer_training_scorecard_share_offer(uuid) to authenticated;
grant execute on function public.get_my_archer_activity_scorecard_copies() to authenticated;
grant execute on function public.get_my_archer_activity_scorecard_copy(uuid) to authenticated;
grant execute on function public.delete_my_archer_activity_scorecard_copy(uuid) to authenticated;

comment on table public.archer_training_scorecard_share_offers is
  'Private offers of completed collective-training participant scorecards. Only the session owner and intended Archer recipient can access them through controlled RPCs.';
comment on table public.archer_activity_scorecard_copies is
  'Immutable personal activity copies created only when the intended Archer accepts a shared training scorecard.';

commit;
