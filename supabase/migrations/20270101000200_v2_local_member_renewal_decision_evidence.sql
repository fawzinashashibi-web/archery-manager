-- Require immutable favourable collegial-decision evidence for local-member renewals.
begin;

create function public.renew_organization_local_member_period_with_decision(
  p_organization_id uuid,
  p_record_id uuid,
  p_effective_on date,
  p_decided_on date,
  p_competent_body text,
  p_source_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period_id uuid;
  v_decision_id uuid;
  v_body text := pg_catalog.btrim(coalesce(p_competent_body, ''));
  v_reference text := nullif(pg_catalog.btrim(coalesce(p_source_reference, '')), '');
begin
  if p_decided_on is null or p_effective_on is null
    or p_decided_on > current_date or p_decided_on > p_effective_on then
    raise exception 'A valid favourable renewal decision dated no later than the new period is required'
      using errcode = '22023';
  end if;
  if v_body = '' or pg_catalog.char_length(v_body) > 160
    or (v_reference is not null and pg_catalog.char_length(v_reference) > 500) then
    raise exception 'Invalid competent body or decision reference' using errcode = '22023';
  end if;

  -- The existing guarded transition performs the definitive account, role,
  -- organization and period checks. Any later failure rolls the whole call back.
  v_period_id := public.transition_organization_local_member_period(
    p_organization_id, p_record_id, 'renew', p_effective_on
  );

  insert into public.organization_local_member_decisions (
    organization_id, member_record_id, decision_kind, decision_outcome,
    decided_on, competent_body, recorded_by_account_id, source_reference
  ) values (
    p_organization_id, p_record_id, 'renewal', 'approved',
    p_decided_on, v_body, auth.uid(), v_reference
  ) returning id into v_decision_id;

  update public.organization_member_record_events
  set source_kind = 'collegial_decision',
      source_reference = v_decision_id::text,
      metadata = coalesce(metadata, '{}'::jsonb) || pg_catalog.jsonb_build_object(
        'decision_id', v_decision_id,
        'competent_body', v_body,
        'decided_on', p_decided_on
      )
  where period_id = v_period_id
    and member_record_id = p_record_id
    and event_type = 'membership_renewed';

  if not found then
    raise exception 'Renewal history event was not recorded' using errcode = '55000';
  end if;

  perform app_private.write_audit_event(
    auth.uid(),
    'organization.local_member_renewal_decision_recorded',
    'organization',
    p_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'member_record_id', p_record_id,
      'period_id', v_period_id,
      'decision_id', v_decision_id,
      'decided_on', p_decided_on
    ),
    null
  );
  return v_period_id;
end;
$$;

revoke all on function public.renew_organization_local_member_period_with_decision(uuid,uuid,date,date,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.renew_organization_local_member_period_with_decision(uuid,uuid,date,date,text,text)
  to authenticated;

comment on function public.renew_organization_local_member_period_with_decision(uuid,uuid,date,date,text,text) is
  'Starts a later local membership period only while atomically recording immutable evidence of a prior favourable renewal decision by the competent body.';

commit;
