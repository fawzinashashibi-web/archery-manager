-- Archery Manager V2
-- Every confirmed active membership receives its initial Organization-space
-- access automatically. Authorized governance can later suspend or revoke it.
-- This does not merge membership, personal-account and space-access lifecycles.
begin;

create function app_private.grant_active_organization_membership_space_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_grant_id uuid;
begin
  if new.status='active' and new.joined_on<=current_date
    and exists (
      select 1 from public.user_accounts u
      where u.id=new.account_id and u.status='active'
    ) then
    insert into public.organization_member_access_grants(
      organization_id,membership_id,account_id,granted_by_account_id
    ) values (
      new.organization_id,new.id,new.account_id,new.created_by_account_id
    )
    on conflict (organization_id,membership_id)
      where status in ('active','suspended') do nothing
    returning id into v_grant_id;

    if v_grant_id is not null then
      insert into public.organization_member_access_events(
        access_grant_id,organization_id,membership_id,account_id,
        event_type,actor_account_id,reason
      ) values (
        v_grant_id,new.organization_id,new.id,new.account_id,
        'access_granted',new.created_by_account_id,
        'Accès initial ouvert lors de l’activation de l’adhésion'
      );
    end if;
  end if;
  return new;
end;
$$;
revoke all on function app_private.grant_active_organization_membership_space_access()
  from public,anon,authenticated,service_role;

create trigger organization_memberships_grant_active_member_space_access
after insert on public.organization_memberships
for each row execute function app_private.grant_active_organization_membership_space_access();

-- Existing active memberships receive the same initial access. Any existing
-- active, suspended or revoked history is respected; never silently undo it.
insert into public.organization_member_access_grants(
  organization_id,membership_id,account_id,granted_by_account_id
)
select m.organization_id,m.id,m.account_id,m.created_by_account_id
from public.organization_memberships m
join public.user_accounts u on u.id=m.account_id and u.status='active'
where m.status='active' and m.joined_on<=current_date
  and not exists (
    select 1 from public.organization_member_access_grants g
    where g.organization_id=m.organization_id and g.membership_id=m.id
  );

insert into public.organization_member_access_events(
  access_grant_id,organization_id,membership_id,account_id,
  event_type,actor_account_id,reason
)
select g.id,g.organization_id,g.membership_id,g.account_id,
  'access_granted',g.granted_by_account_id,
  'Accès initial ouvert lors de la reprise des adhésions actives'
from public.organization_member_access_grants g
join public.organization_memberships m
  on m.id=g.membership_id and m.organization_id=g.organization_id
where m.status='active' and m.joined_on<=current_date
  and not exists (
    select 1 from public.organization_member_access_events e
    where e.access_grant_id=g.id and e.event_type='access_granted'
  );

comment on function app_private.grant_active_organization_membership_space_access() is
  'Creates the initial Organization-space access grant and audit event for each newly recorded active membership. Does not recreate access on unrelated updates; suspended/revoked grants remain under explicit governance control.';
comment on function app_private.has_organization_member_space_access(uuid,uuid) is
  'Canonical effective-access predicate: true only for an active grant linked to a current active membership and active personal account. Confirmed active memberships receive initial access automatically; authorized governance may suspend or revoke it.';
comment on table public.organization_member_access_grants is
  'Organization-scoped access lifecycle, initially provisioned when membership becomes active. It remains separate from membership status and personal account status. Revoked grants are terminal; a later membership period or explicit new grant creates a separate history row.';

commit;
