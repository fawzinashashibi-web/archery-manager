-- Per-target validation state for participant scorecards, matching the V1 workflow.
begin;

create table public.archer_training_participant_scorecard_targets (
 scorecard_id uuid not null references public.archer_training_participant_scorecards(id) on delete cascade,
 target_id uuid not null,
 target_number integer not null check(target_number between 1 and 1000),
 validated_at timestamptz not null default pg_catalog.clock_timestamp(),
 primary key(scorecard_id,target_id)
);
create index archer_training_participant_scorecard_targets_order_idx
 on public.archer_training_participant_scorecard_targets(scorecard_id,target_number);
alter table public.archer_training_participant_scorecard_targets enable row level security;
alter table public.archer_training_participant_scorecard_targets force row level security;
revoke all on table public.archer_training_participant_scorecard_targets from public,anon,authenticated,service_role;

create function public.get_my_archer_training_participant_validated_targets(p_scorecard_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_result jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 if not exists(
  select 1 from public.archer_training_participant_scorecards sc
  where sc.id=p_scorecard_id and sc.owner_account_id=v_actor
 ) then
  raise exception 'Training score sheet not found' using errcode='42501';
 end if;
 select coalesce(pg_catalog.jsonb_agg(t.target_id order by t.target_number),'[]'::jsonb)
 into v_result
 from public.archer_training_participant_scorecard_targets t
 where t.scorecard_id=p_scorecard_id;
 return v_result;
end;
$$;

create function public.set_my_archer_training_participant_target_validated(
 p_scorecard_id uuid,p_target_id uuid,p_target_number integer,p_validated boolean
)
returns jsonb
language plpgsql
security definer
set search_path=''
as $$
declare
 v_actor uuid:=auth.uid();
 v_snapshot jsonb;
begin
 if v_actor is null or not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
  raise exception 'An active personal account is required' using errcode='42501';
 end if;
 select c.configuration_snapshot into v_snapshot
 from public.archer_training_participant_scorecards sc
 join public.archer_training_courses c on c.id=sc.course_id and c.account_id=sc.owner_account_id
 where sc.id=p_scorecard_id and sc.owner_account_id=v_actor;
 if v_snapshot is null then raise exception 'Training score sheet not found' using errcode='42501'; end if;
 if p_target_id is null or p_target_number is null or p_target_number not between 1 and 1000
  or p_validated is null
  or not exists(
   select 1 from pg_catalog.jsonb_array_elements(v_snapshot->'targets') t
   where t->'target'->>'id'=p_target_id::text and t->'target'->>'number'=p_target_number::text
  ) then
  raise exception 'Target does not belong to the saved score sheet' using errcode='22023';
 end if;

 if p_validated then
  insert into public.archer_training_participant_scorecard_targets(scorecard_id,target_id,target_number)
  values(p_scorecard_id,p_target_id,p_target_number)
  on conflict(scorecard_id,target_id) do update set
   target_number=excluded.target_number,validated_at=pg_catalog.clock_timestamp();
 else
  delete from public.archer_training_participant_scorecard_targets
  where scorecard_id=p_scorecard_id and target_id=p_target_id;
 end if;

 return public.get_my_archer_training_participant_validated_targets(p_scorecard_id);
end;
$$;

revoke all on function public.get_my_archer_training_participant_validated_targets(uuid) from public,anon,authenticated,service_role;
revoke all on function public.set_my_archer_training_participant_target_validated(uuid,uuid,integer,boolean) from public,anon,authenticated,service_role;
grant execute on function public.get_my_archer_training_participant_validated_targets(uuid) to authenticated;
grant execute on function public.set_my_archer_training_participant_target_validated(uuid,uuid,integer,boolean) to authenticated;

comment on table public.archer_training_participant_scorecard_targets is
 'Per-target completion flags on an Archer-owned participant scorecard, independently of the arrow impact records.';

commit;
