-- Archery Manager V2
-- Board-change authority begins only when the relevant office/delegation is effective.
begin;

create or replace function app_private.has_effective_organization_board_change_reporter_authority(
  p_organization_id uuid,
  p_actor uuid,
  p_reporter_role text
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_actor is not null
    and p_reporter_role in ('president','secretary','secretary_adjunct','treasurer','treasurer_adjunct')
    and app_private.has_organization_member_space_access(p_organization_id,p_actor)
    and exists (
      select 1
      from public.organization_memberships m
      join public.user_accounts u on u.id=m.account_id and u.status='active'
      where m.organization_id=p_organization_id
        and m.account_id=p_actor
        and m.status='active'
        and m.joined_on<=current_date
    )
    and case p_reporter_role
      when 'president' then exists (
        select 1 from public.organization_office_assignments a
        where a.organization_id=p_organization_id
          and a.account_id=p_actor
          and a.office_code='president'
          and a.status='active'
          and a.assigned_on<=current_date
      )
      when 'secretary' then exists (
        select 1 from public.organization_office_assignments a
        where a.organization_id=p_organization_id
          and a.account_id=p_actor
          and a.office_code='secretary'
          and a.status='active'
          and a.assigned_on<=current_date
      )
      when 'treasurer' then exists (
        select 1 from public.organization_office_assignments a
        where a.organization_id=p_organization_id
          and a.account_id=p_actor
          and a.office_code='treasurer'
          and a.status='active'
          and a.assigned_on<=current_date
      )
      when 'secretary_adjunct' then exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.organization_office_assignments titular
          on titular.id=d.titular_assignment_id
         and titular.organization_id=d.organization_id
         and titular.office_code='secretary'
         and titular.status='active'
         and titular.assigned_on<=current_date
        join public.organization_adjunct_activations activation
          on activation.delegation_id=d.id
         and activation.starts_at<=pg_catalog.statement_timestamp()
         and (activation.ends_at is null or activation.ends_at>pg_catalog.statement_timestamp())
        where d.organization_id=p_organization_id
          and d.adjunct_account_id=p_actor
          and d.status='active'
          and d.assigned_on<=current_date
      )
      when 'treasurer_adjunct' then exists (
        select 1
        from public.organization_adjunct_delegations d
        join public.organization_office_assignments titular
          on titular.id=d.titular_assignment_id
         and titular.organization_id=d.organization_id
         and titular.office_code='treasurer'
         and titular.status='active'
         and titular.assigned_on<=current_date
        join public.organization_adjunct_activations activation
          on activation.delegation_id=d.id
         and activation.starts_at<=pg_catalog.statement_timestamp()
         and (activation.ends_at is null or activation.ends_at>pg_catalog.statement_timestamp())
        where d.organization_id=p_organization_id
          and d.adjunct_account_id=p_actor
          and d.status='active'
          and d.assigned_on<=current_date
      )
      else false
    end;
$$;

revoke all on function app_private.has_effective_organization_board_change_reporter_authority(uuid,uuid,text)
  from public,anon,authenticated,service_role;

create function app_private.validate_effective_board_change_cycle_authority()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.has_effective_organization_board_change_reporter_authority(
    new.organization_id,new.opened_by_account_id,'president'
  ) then
    raise exception 'The President must have an effective appointment, active membership, account and Organization-space access to open a board-change cycle'
      using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_effective_board_change_cycle_authority()
  from public,anon,authenticated,service_role;

create trigger organization_board_change_cycles_effective_authority
before insert on public.organization_board_change_cycles
for each row execute function app_private.validate_effective_board_change_cycle_authority();

create function app_private.validate_effective_board_change_reporter_authority()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app_private.has_effective_organization_board_change_reporter_authority(
    (select c.organization_id from public.organization_board_change_cycles c where c.id=new.cycle_id),
    new.reporter_account_id,
    new.reporter_role
  ) then
    raise exception 'The board-change reporter role, appointment and any adjunct activation must be effective before submitting a declaration'
      using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function app_private.validate_effective_board_change_reporter_authority()
  from public,anon,authenticated,service_role;

create trigger organization_board_change_reports_effective_authority
before insert on public.organization_board_change_reports
for each row execute function app_private.validate_effective_board_change_reporter_authority();

-- Keep the existing participant-specific payload logic private. This wrapper
-- prevents a future-dated officeholder from entering a pending cycle before
-- their authority becomes effective, while preserving access to an already
-- submitted personal declaration and to confirmed-cycle participants.
create or replace function public.get_organization_board_change_cycle(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_cycle public.organization_board_change_cycles%rowtype;
  v_has_own_report boolean;
  v_has_effective_pending_role boolean;
begin
  if v_actor is null then
    raise exception 'Authentication required' using errcode='28000';
  end if;
  if not app_private.has_organization_member_space_access(p_organization_id,v_actor) then
    raise exception 'An active Organization space access is required' using errcode='42501';
  end if;

  select c.* into v_cycle
  from public.organization_board_change_cycles c
  where c.organization_id=p_organization_id
  order by c.opened_at desc
  limit 1;

  if not found then
    if not app_private.has_effective_organization_board_change_reporter_authority(
      p_organization_id,v_actor,'president'
    ) then
      raise exception 'Only the effectively appointed President may inspect an empty board-change state'
        using errcode='42501';
    end if;
  elsif v_cycle.status='awaiting_confirmation' then
    select exists (
      select 1 from public.organization_board_change_reports r
      where r.cycle_id=v_cycle.id and r.reporter_account_id=v_actor
    ) into v_has_own_report;

    if not v_has_own_report then
      v_has_effective_pending_role :=
        app_private.has_effective_organization_board_change_reporter_authority(p_organization_id,v_actor,'president')
        or app_private.has_effective_organization_board_change_reporter_authority(p_organization_id,v_actor,'secretary')
        or app_private.has_effective_organization_board_change_reporter_authority(p_organization_id,v_actor,'secretary_adjunct')
        or app_private.has_effective_organization_board_change_reporter_authority(p_organization_id,v_actor,'treasurer')
        or app_private.has_effective_organization_board_change_reporter_authority(p_organization_id,v_actor,'treasurer_adjunct');
      if not v_has_effective_pending_role then
        raise exception 'An effective board-change office or activated adjunct delegation is required to inspect a pending cycle'
          using errcode='42501';
      end if;
    end if;
  end if;

  return app_private.get_organization_board_change_cycle_unfiltered(p_organization_id);
end;
$$;
revoke all on function public.get_organization_board_change_cycle(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.get_organization_board_change_cycle(uuid) to authenticated;

comment on function app_private.has_effective_organization_board_change_reporter_authority(uuid,uuid,text) is
  'Role-specific board-change authority requires active membership, account and Organization-space access plus an office assignment/delegation effective today and an active temporary adjunct activation.';
comment on function public.get_organization_board_change_cycle(uuid) is
  'Participant-scoped board-change read. Pending-cycle access requires effective office/delegation dates unless the actor is retrieving their own already-submitted report; confirmed cycles remain restricted to recorded participants.';

commit;
