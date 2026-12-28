-- Preserve the equipment characteristics selected by the marker on each training score sheet.
-- These are optional, scorecard-scoped historical values, not a live equipment-profile lookup.
begin;

alter table public.archer_training_participant_scorecards
  add column bow_type text
    check (bow_type is null or bow_type in ('compound','recurve','longbow','historical_bow')),
  add column sight_used boolean,
  add column equipment_confirmed_at timestamptz;

create function public.set_my_archer_training_participant_scorecard_equipment(
  p_scorecard_id uuid,
  p_bow_type text,
  p_sight_used boolean
)
returns timestamptz
language plpgsql
security definer
set search_path=''
as $$
declare
  v_actor uuid:=auth.uid();
  v_confirmed_at timestamptz;
begin
  if v_actor is null or not exists(
    select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
  ) then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if p_bow_type is not null and p_bow_type not in ('compound','recurve','longbow','historical_bow') then
    raise exception 'Invalid training bow type' using errcode='22023';
  end if;
  if p_scorecard_id is null or not exists(
    select 1 from public.archer_training_participant_scorecards sc
    where sc.id=p_scorecard_id and sc.owner_account_id=v_actor and sc.status='in_progress'
  ) then
    raise exception 'Training score sheet not found or no longer editable' using errcode='42501';
  end if;
  if exists(
    select 1 from public.archer_training_participant_scorecard_shots shot
    where shot.scorecard_id=p_scorecard_id
  ) then
    raise exception 'Training equipment is locked after the first arrow is recorded' using errcode='55000';
  end if;

  v_confirmed_at:=pg_catalog.clock_timestamp();
  update public.archer_training_participant_scorecards
  set bow_type=p_bow_type,
      sight_used=p_sight_used,
      equipment_confirmed_at=v_confirmed_at
  where id=p_scorecard_id and owner_account_id=v_actor;

  return v_confirmed_at;
end;
$$;

revoke all on function public.set_my_archer_training_participant_scorecard_equipment(uuid,text,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.set_my_archer_training_participant_scorecard_equipment(uuid,text,boolean)
  to authenticated;

comment on column public.archer_training_participant_scorecards.bow_type is
  'Optional bow type confirmed by the training scorecard marker; frozen on this score sheet.';
comment on column public.archer_training_participant_scorecards.sight_used is
  'Optional sight usage confirmed by the training scorecard marker; null means not specified.';
comment on column public.archer_training_participant_scorecards.equipment_confirmed_at is
  'When the marker confirmed the optional training equipment fields, including an intentional blank selection.';

commit;
