-- Preserve unambiguous legacy submission and the delegated Secretary Adjunct queue.
begin;

-- Recreate both overloads so the two-argument function no longer has a default.
-- Dropping the wrapper first avoids leaving a stale SQL dependency on its target.
drop function public.submit_organization_membership_application(uuid);
drop function public.submit_organization_membership_application(uuid,uuid);

create function public.submit_organization_membership_application(
  p_organization_id uuid,
  p_selected_offer_id uuid
) returns uuid
language plpgsql security definer set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_id uuid;
  v_offer public.organization_membership_offers%rowtype;
  v_has_offers boolean;
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if not exists(select 1 from public.organizations o where o.id=p_organization_id and o.verification_status='verified') then
    raise exception 'Only a verified organization can receive membership applications' using errcode='42501';
  end if;
  if exists(select 1 from public.organization_memberships m where m.organization_id=p_organization_id and m.account_id=v_actor and m.status='active') then
    raise exception 'An active membership already exists' using errcode='23505';
  end if;

  select exists(
    select 1 from public.organization_membership_offers f
    where f.organization_id=p_organization_id and f.is_active
  ) into v_has_offers;

  if p_selected_offer_id is not null then
    select f.* into v_offer
    from public.organization_membership_offers f
    where f.id=p_selected_offer_id and f.organization_id=p_organization_id and f.is_active;
    if not found then raise exception 'The selected membership offer is unavailable' using errcode='22023'; end if;
  elsif v_has_offers then
    raise exception 'A published membership offer must be selected' using errcode='22023';
  end if;

  insert into public.organization_membership_applications(
    organization_id,account_id,selected_offer_id,selected_offer_label,
    selected_offer_amount_cents,selected_offer_currency,selected_offer_period_label
  ) values (
    p_organization_id,v_actor,
    case when p_selected_offer_id is null then null else v_offer.id end,
    case when p_selected_offer_id is null then null else v_offer.label end,
    case when p_selected_offer_id is null then null else v_offer.amount_cents end,
    case when p_selected_offer_id is null then null else v_offer.currency end,
    case when p_selected_offer_id is null then null else v_offer.period_label end
  ) returning id into v_id;

  perform app_private.write_audit_event(v_actor,'organization.membership_application_submitted',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('application_id',v_id,'selected_offer_id',p_selected_offer_id),null);
  return v_id;
end;
$function$;

create function public.submit_organization_membership_application(p_organization_id uuid)
returns uuid
language sql security definer set search_path = ''
as $function$
  select public.submit_organization_membership_application(p_organization_id, null::uuid);
$function$;

-- Re-apply the effective authority predicate: active Secretary OR activated Secretary Adjunct,
-- with the current Organization space access still required by the helper.
create or replace function public.get_organization_membership_application_queue(p_organization_id uuid)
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
as $function$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  if not app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor) then
    raise exception 'Only the active Secretary or activated Secretary Adjunct with current Organization access may view this queue'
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
$function$;

revoke all on function public.submit_organization_membership_application(uuid) from public,anon,authenticated,service_role;
grant execute on function public.submit_organization_membership_application(uuid) to authenticated;
revoke all on function public.submit_organization_membership_application(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.submit_organization_membership_application(uuid,uuid) to authenticated;
revoke all on function public.get_organization_membership_application_queue(uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_membership_application_queue(uuid) to authenticated;

comment on function public.submit_organization_membership_application(uuid,uuid) is
  'Submits an application with an explicit optional offer UUID argument; selection is required whenever active offers exist. The separate one-argument compatibility wrapper remains unambiguous.';
comment on function public.get_organization_membership_application_queue(uuid) is
  'Secretary-only pending application queue for the active Secretary or activated Secretary Adjunct with current space access. Includes immutable selected offer snapshot.';
commit;
