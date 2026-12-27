begin;
create function public.get_organization_membership_application_history(p_organization_id uuid,p_limit integer default 100)
returns table(application_id uuid,applicant_account_id uuid,applicant_email text,application_status text,submitted_at timestamptz,decided_at timestamptz,withdrawn_at timestamptz,selected_offer_label text,selected_offer_amount_cents integer,selected_offer_currency text,selected_offer_period_label text,decision_outcome text,decided_on date,competent_body text,recorded_by_account_id uuid,recorded_by_email text)
language plpgsql stable security definer set search_path = '' as $$
declare v_actor uuid := auth.uid();
begin
 if v_actor is null then raise exception 'Authentication required' using errcode='28000'; end if;
 if p_limit is null or p_limit<1 or p_limit>200 then raise exception 'History limit must be between 1 and 200' using errcode='22023'; end if;
 if not (app_private.organization_actor_has_presidential_authority(p_organization_id) or app_private.has_secretary_membership_admin_authority(p_organization_id,v_actor)) then
  raise exception 'Not authorized to view membership application history' using errcode='42501';
 end if;
 return query select a.id,a.account_id,applicant.email::text,a.status,a.submitted_at,a.decided_at,a.withdrawn_at,
  a.selected_offer_label,a.selected_offer_amount_cents,a.selected_offer_currency,a.selected_offer_period_label,
  d.decision_outcome,d.decided_on,d.competent_body,d.recorded_by_account_id,recorder.email::text
 from public.organization_membership_applications a
 join auth.users applicant on applicant.id=a.account_id
 left join public.organization_membership_decisions d on d.application_id=a.id and d.decision_kind='initial_admission'
 left join auth.users recorder on recorder.id=d.recorded_by_account_id
 where a.organization_id=p_organization_id
 order by a.submitted_at desc,a.id desc limit p_limit;
end;
$$;
revoke all on function public.get_organization_membership_application_history(uuid,integer) from public,anon,authenticated,service_role;
grant execute on function public.get_organization_membership_application_history(uuid,integer) to authenticated;
comment on function public.get_organization_membership_application_history(uuid,integer) is
 'Returns limited organization application history to active President, delegated Vice-President, Secretary or activated Secretary Adjunct; excludes source document references.';
commit;
