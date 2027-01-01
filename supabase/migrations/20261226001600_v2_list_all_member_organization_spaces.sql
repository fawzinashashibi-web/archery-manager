-- Archery Manager V2
-- Every active member with effective space access can select the Organization
-- space. Application responsibilities are descriptive, not an access prerequisite.
begin;

create or replace function public.get_my_organizations()
returns table (
  organization_id uuid,display_name text,legal_name text,
  verification_status text,responsibilities text[],is_provisional boolean
)
language sql stable security definer
set search_path = ''
as $$
  select o.id,o.display_name,o.legal_name,o.verification_status,
    coalesce(
      pg_catalog.array_agg(distinct a.office_code order by a.office_code)
        filter (where a.office_code is not null),
      array[]::text[]
    ),
    o.verification_status<>'verified'
  from public.organizations o
  join public.organization_memberships m
    on m.organization_id=o.id and m.account_id=auth.uid()
   and m.status='active' and m.joined_on<=current_date
  join public.organization_member_access_grants g
    on g.organization_id=o.id and g.membership_id=m.id
   and g.account_id=m.account_id and g.status='active'
  join public.user_accounts u on u.id=auth.uid() and u.status='active'
  left join public.organization_office_assignments a
    on a.organization_id=o.id and a.account_id=auth.uid()
   and a.status='active' and a.assigned_on<=current_date
  group by o.id,o.display_name,o.legal_name,o.verification_status,o.created_at
  order by o.created_at desc;
$$;

revoke all on function public.get_my_organizations() from public,anon,authenticated,service_role;
grant execute on function public.get_my_organizations() to authenticated;
comment on function public.get_my_organizations() is
  'Lists every Organization in which the caller has an active membership, active personal account and active organization-scoped access grant. Application responsibilities are returned as an empty or populated list and are not required for ordinary member access.';

commit;
