-- Preserve the exact public membership offer selected by each applicant.
begin;

alter table public.organization_membership_applications
  add column selected_offer_id uuid references public.organization_membership_offers(id) on delete set null,
  add column selected_offer_label text,
  add column selected_offer_amount_cents integer,
  add column selected_offer_currency text,
  add column selected_offer_period_label text;

alter table public.organization_membership_applications
  add constraint organization_membership_applications_offer_snapshot_check check (
    (selected_offer_label is null and selected_offer_amount_cents is null
      and selected_offer_currency is null and selected_offer_period_label is null)
    or
    (selected_offer_label is not null and pg_catalog.char_length(selected_offer_label) between 2 and 80
      and selected_offer_amount_cents between 0 and 10000000
      and selected_offer_currency = 'EUR'
      and selected_offer_period_label is not null
      and pg_catalog.char_length(selected_offer_period_label) between 2 and 80)
  );

drop function public.submit_organization_membership_application(uuid);
create function public.submit_organization_membership_application(
  p_organization_id uuid,
  p_selected_offer_id uuid default null
) returns uuid
language plpgsql security definer set search_path = ''
as $$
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
    where f.id=p_selected_offer_id
      and f.organization_id=p_organization_id
      and f.is_active;
    if not found then
      raise exception 'The selected membership offer is unavailable' using errcode='22023';
    end if;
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
$$;

drop function public.get_my_organization_membership_applications();
create function public.get_my_organization_membership_applications()
returns table(
  application_id uuid,organization_id uuid,organization_name text,status text,
  submitted_at timestamptz,decided_at timestamptz,withdrawn_at timestamptz,
  selected_offer_label text,selected_offer_amount_cents integer,
  selected_offer_currency text,selected_offer_period_label text
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if not exists(select 1 from public.user_accounts u where u.id=v_actor and u.status='active') then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  return query
    select a.id,a.organization_id,o.display_name,a.status,a.submitted_at,a.decided_at,a.withdrawn_at,
      a.selected_offer_label,a.selected_offer_amount_cents,a.selected_offer_currency,a.selected_offer_period_label
    from public.organization_membership_applications a
    join public.organizations o on o.id=a.organization_id
    where a.account_id=v_actor
    order by a.submitted_at desc,a.id desc;
end;
$$;

revoke all on function public.submit_organization_membership_application(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_my_organization_membership_applications() from public,anon,authenticated,service_role;
grant execute on function public.submit_organization_membership_application(uuid,uuid) to authenticated;
grant execute on function public.get_my_organization_membership_applications() to authenticated;

comment on column public.organization_membership_applications.selected_offer_id is
  'Selected offer reference; nullable if the offer is later deleted. The immutable snapshot columns preserve what the applicant selected.';
comment on column public.organization_membership_applications.selected_offer_label is
  'Snapshot of the selected public membership offer label at application submission.';
comment on function public.submit_organization_membership_application(uuid,uuid) is
  'Submits an application with an optional selected offer; selection is required whenever the verified organization has active published offers.';
commit;
