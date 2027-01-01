-- Keep the original one-argument RPC available for clients created before offer selection.
-- The wrapper delegates to the new implementation: it remains valid only when the
-- organization has no active offers, because the new function enforces selection.
begin;

create or replace function public.submit_organization_membership_application(
  p_organization_id uuid
) returns uuid
language sql
security definer
set search_path = ''
as $$
  select public.submit_organization_membership_application(p_organization_id, null::uuid);
$$;

revoke all on function public.submit_organization_membership_application(uuid) from public, anon, authenticated, service_role;
grant execute on function public.submit_organization_membership_application(uuid) to authenticated;

comment on function public.submit_organization_membership_application(uuid) is
  'Backward-compatible RPC for clients predating offer selection. Submissions are accepted only when the organization has no active offers; otherwise the caller must use the two-argument RPC and select an offer.';

commit;
