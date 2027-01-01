-- Admission approval must always be recorded together with the resulting membership.
begin;

-- Keep the lower-level decision writer internal. The public workflow is the
-- atomic decision-and-admission RPC, which also creates the membership.
revoke all on function public.record_organization_application_decision(uuid,text,date,text,text)
  from public, anon, authenticated, service_role;

comment on function public.record_organization_application_decision(uuid,text,date,text,text) is
  'Internal decision writer. Authenticated callers must use record_organization_application_decision_and_admission so approval and membership creation remain atomic.';

commit;
