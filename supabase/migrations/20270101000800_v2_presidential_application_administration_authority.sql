-- President and delegated Vice-President inherit full Organization administration rights,
-- including the operational processing of applications already decided by the competent body.
begin;

create or replace function app_private.has_secretary_membership_admin_authority(
  p_organization_id uuid, p_actor uuid
) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select app_private.organization_actor_has_presidential_authority(p_organization_id)
  or exists (
    select 1
    from public.organization_memberships m
    join public.organization_office_assignments secretary
      on secretary.organization_id=m.organization_id
     and secretary.office_code='secretary'
     and secretary.status='active'
     and secretary.assigned_on<=current_date
    join public.organization_adjunct_delegations d
      on d.organization_id=m.organization_id
     and d.titular_assignment_id=secretary.id
     and d.adjunct_account_id=m.account_id
     and d.status='active'
     and d.assigned_on<=current_date
    join public.organization_adjunct_activations activation
      on activation.delegation_id=d.id
     and activation.starts_at <= pg_catalog.clock_timestamp()
     and (activation.ends_at is null or activation.ends_at > pg_catalog.clock_timestamp())
    join public.organizations org
      on org.id=m.organization_id and org.verification_status='verified'
    join public.user_accounts actor
      on actor.id=m.account_id and actor.status='active'
    where m.organization_id=p_organization_id
      and m.account_id=p_actor and m.status='active'
  )
  or exists (
    select 1
    from public.organization_memberships m
    join public.organization_office_assignments secretary
      on secretary.organization_id=m.organization_id
     and secretary.account_id=m.account_id
     and secretary.office_code='secretary' and secretary.status='active'
     and secretary.assigned_on<=current_date
    join public.organizations org
      on org.id=m.organization_id and org.verification_status='verified'
    join public.user_accounts actor
      on actor.id=m.account_id and actor.status='active'
    where m.organization_id=p_organization_id
      and m.account_id=p_actor and m.status='active'
  );
$$;

revoke all on function app_private.has_secretary_membership_admin_authority(uuid,uuid)
  from public, anon, authenticated, service_role;

comment on function app_private.has_secretary_membership_admin_authority(uuid,uuid) is
  'Historical helper name: effective application-administration authority for the President or delegated Vice-President, active Secretary, or currently activated Secretary Adjunct. Secretary-side access remains limited to transcribing decisions already made by the competent body.';

commit;
