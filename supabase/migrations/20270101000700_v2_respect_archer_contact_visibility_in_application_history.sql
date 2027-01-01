-- Apply the Archer's explicit contact-sharing choice to pending and historical applications.
begin;

create or replace function public.get_organization_membership_application_queue(p_organization_id uuid)
returns table(
  application_id uuid,applicant_account_id uuid,applicant_email text,submitted_at timestamptz,
  selected_offer_label text,selected_offer_amount_cents integer,selected_offer_currency text,selected_offer_period_label text
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid();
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
    select a.id,a.account_id,
      case when exists(
        select 1 from public.archer_profile_visibility v
        where v.account_id=a.account_id and v.field_key='contact_email'
          and 'affiliated_organization'=any(v.enabled_audiences)
      ) then au.email::text else null::text end,
      a.submitted_at,a.selected_offer_label,a.selected_offer_amount_cents,a.selected_offer_currency,a.selected_offer_period_label
    from public.organization_membership_applications a
    join auth.users au on au.id=a.account_id
    where a.organization_id=p_organization_id and a.status='submitted'
    order by a.submitted_at,a.id;
end;
$$;

create or replace function public.get_organization_membership_application_history(p_organization_id uuid,p_limit integer default 100)
returns table(
  application_id uuid,applicant_account_id uuid,applicant_email text,application_status text,
  submitted_at timestamptz,decided_at timestamptz,withdrawn_at timestamptz,
  selected_offer_label text,selected_offer_amount_cents integer,selected_offer_currency text,
  selected_offer_period_label text,decision_outcome text,decided_on date,competent_body text,
  recorded_by_account_id uuid,recorded_by_email text
)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid:=auth.uid();
begin
  if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
  if p_limit is null or p_limit<1 or p_limit>200 then
    raise exception 'History limit must be between 1 and 200' using errcode='22023';
  end if;
  if not (
    app_private.organization_actor_has_presidential_authority(p_organization_id)
    or app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor)
  ) then
    raise exception 'Not authorized to view membership application history' using errcode='42501';
  end if;
  return query
    select a.id,a.account_id,
      case when exists(
        select 1 from public.archer_profile_visibility v
        where v.account_id=a.account_id and v.field_key='contact_email'
          and 'affiliated_organization'=any(v.enabled_audiences)
      ) then applicant.email::text else null::text end,
      a.status,a.submitted_at,a.decided_at,a.withdrawn_at,
      a.selected_offer_label,a.selected_offer_amount_cents,a.selected_offer_currency,a.selected_offer_period_label,
      d.decision_outcome,d.decided_on,d.competent_body,d.recorded_by_account_id,
      null::text
    from public.organization_membership_applications a
    join auth.users applicant on applicant.id=a.account_id
    left join public.organization_membership_decisions d on d.application_id=a.id and d.decision_kind='initial_admission'
    where a.organization_id=p_organization_id
    order by a.submitted_at desc,a.id desc
    limit p_limit;
end;
$$;

revoke all on function public.get_organization_membership_application_queue(uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_organization_membership_application_history(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_membership_application_queue(uuid) to authenticated;
grant execute on function public.get_organization_membership_application_history(uuid,integer) to authenticated;
comment on function public.get_organization_membership_application_queue(uuid) is
  'Secretary queue exposes applicant email only with explicit affiliated_organization contact_email visibility.';
comment on function public.get_organization_membership_application_history(uuid,integer) is
  'Application history exposes applicant email only with explicit affiliated_organization contact_email visibility and never exposes the recorder private email.';

commit;
