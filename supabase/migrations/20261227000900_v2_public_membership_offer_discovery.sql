-- Public, non-enumerable lookup for an explicitly shared organization membership link.
-- Only verified organization names and active, owner-published fee offers are exposed.
begin;

create or replace function public.get_verified_organization_membership_application_target(p_organization_id uuid)
returns table(organization_id uuid, organization_name text)
language sql stable security definer set search_path = ''
as $$
  select o.id,o.display_name
  from public.organizations o
  where o.id=p_organization_id and o.verification_status='verified';
$$;
revoke all on function public.get_verified_organization_membership_application_target(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.get_verified_organization_membership_application_target(uuid) to anon,authenticated;

create or replace function public.get_public_organization_membership_offers(p_organization_id uuid)
returns table(offer_id uuid,label text,description text,amount_cents integer,currency text,period_label text,display_order integer)
language sql stable security definer set search_path = ''
as $$
  select f.id,f.label,f.description,f.amount_cents,f.currency,f.period_label,f.display_order
  from public.organization_membership_offers f
  join public.organizations o on o.id=f.organization_id
  where f.organization_id=p_organization_id and f.is_active and o.verification_status='verified'
  order by f.display_order,f.label,f.id;
$$;
revoke all on function public.get_public_organization_membership_offers(uuid)
  from public,anon,authenticated,service_role;
grant execute on function public.get_public_organization_membership_offers(uuid) to anon,authenticated;

comment on function public.get_verified_organization_membership_application_target(uuid) is
  'Non-enumerable shared-link lookup. Anonymous visitors receive only the public name of the exact verified organization identified by the supplied UUID.';
comment on function public.get_public_organization_membership_offers(uuid) is
  'Returns only active public membership fee offers for the exact verified organization UUID; safe for anonymous visitors arriving through a shared link.';
commit;
