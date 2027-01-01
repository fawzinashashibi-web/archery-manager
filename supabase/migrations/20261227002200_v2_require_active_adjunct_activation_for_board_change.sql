-- Archery Manager V2
-- Board-change reporting must honor the temporary activation of adjuncts.
-- An active delegation alone does not grant the adjunct acting authority.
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

comment on function app_private.has_effective_organization_board_change_reporter_authority(uuid,uuid,text) is
  'Role-specific board-change authority requires active membership, account and Organization-space access plus an effective office assignment; adjunct authority additionally requires a currently active temporary activation.';

commit;
