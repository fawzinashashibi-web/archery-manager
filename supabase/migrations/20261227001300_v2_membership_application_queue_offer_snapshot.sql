-- Show the immutable offer selected by each applicant to authorized organization staff.
begin;
drop function public.get_organization_membership_application_queue(uuid);
create function public.get_organization_membership_application_queue(p_organization_id uuid)
returns table(
  application_id uuid,
  applicant_account_id uuid,
  applicant_email text,
  submitted_at timestamptz,
  selected_offer_label text,
  selected_offer_amount_cents integer,
  selected_offer_currency text,
  selected_offer_period_label text
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if not exists(
    select 1 from public.organization_memberships m
    join public.organization_office_assignments a on a.organization_id=m.organization_id
      and a.account_id=m.account_id and a.office_code='secretary' and a.status='active'
    join public.organizations o on o.id=m.organization_id
    where m.organization_id=p_organization_id and m.account_id=v_actor
      and m.status='active' and o.verification_status='verified'
  ) then
    raise exception 'Only the active Secretary of a verified organization may view its application queue'
      using errcode='42501';
  end if;
  return query
    select a.id,a.account_id,u.email::text,a.submitted_at,
      a.selected_offer_label,a.selected_offer_amount_cents,a.selected_offer_currency,a.selected_offer_period_label
    from public.organization_membership_applications a
    join auth.users u on u.id=a.account_id
    where a.organization_id=p_organization_id and a.status='submitted'
    order by a.submitted_at,a.id;
end;
$$;
revoke all on function public.get_organization_membership_application_queue(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_membership_application_queue(uuid) to authenticated;
comment on function public.get_organization_membership_application_queue(uuid) is
  'Secretary-only pending application queue. Exposes applicant email and the selected public offer snapshot only to the active Secretary of the verified organization.';
commit;
