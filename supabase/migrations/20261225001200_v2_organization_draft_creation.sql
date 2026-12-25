-- Archery Manager V2
-- Lot 1 — organization draft creation and provisional founder access.
--
-- A newly created organization remains a draft. Its creator receives a
-- provisional President responsibility and an active founding membership so
-- they can prepare the entity for verification. This is an application role,
-- not a statement about the statutory composition of the association's board.
-- Federations remain draft requests and receive no active management role
-- until their verification/activation workflow is implemented.

begin;

alter table public.organizations
  add column verification_status text not null default 'draft',
  add constraint organizations_verification_status_check
    check (verification_status in ('draft', 'pending_verification', 'verified', 'rejected'));

alter table public.federations
  add column verification_status text not null default 'draft',
  add constraint federations_verification_status_check
    check (verification_status in ('draft', 'pending_verification', 'verified', 'rejected'));

comment on column public.organizations.verification_status is
  'Platform verification state, independent from operational lifecycle and federation affiliation.';
comment on column public.federations.verification_status is
  'Platform verification state. A federation creator remains a requester until verification and activation.';
comment on column public.organizations.created_by_account_id is
  'Originating account. The create RPC also creates a provisional President application responsibility and founding membership; this column alone grants no access.';
comment on column public.federations.created_by_account_id is
  'Originating requester account. This column alone grants no federation management access.';

-- These assignments are application responsibilities used for scoped access.
-- They are deliberately distinct from the statutory board composition that
-- may be recorded in an independent board-change snapshot.
comment on table public.organization_office_assignments is
  'Historical application responsibility assignments for one organization. These assignments grant scoped Archery Manager access and are distinct from statutory board mandates.';
comment on column public.organization_office_assignments.office_code is
  'Application responsibility code: president, secretary, treasurer, it_manager or vice_president. This is not the statutory board register.';

create or replace function app_private.create_organization(
  p_display_name text,
  p_legal_name text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_status public.user_account_status;
  v_organization_id uuid;
  v_membership_id uuid;
begin
  v_actor := auth.uid();

  if v_actor is null then
    raise exception 'Authentication required' using errcode = '28000';
  end if;

  select ua.status
    into v_status
    from public.user_accounts ua
    where ua.id = v_actor;

  if not found or v_status <> 'active' then
    raise exception 'An active personal account is required'
      using errcode = '42501';
  end if;

  insert into public.organizations (
    display_name,
    legal_name,
    created_by_account_id,
    verification_status
  )
  values (
    pg_catalog.btrim(p_display_name),
    nullif(pg_catalog.btrim(p_legal_name), ''),
    v_actor,
    'draft'
  )
  returning id into v_organization_id;

  -- The founder is recorded as an active member of the draft organization.
  -- This is a founding record, not an admission decision for an ordinary
  -- applicant; the source is therefore explicitly marked as system-created.
  insert into public.organization_memberships (
    organization_id,
    account_id,
    status,
    joined_on,
    created_by_account_id
  )
  values (
    v_organization_id,
    v_actor,
    'active',
    pg_catalog.current_date,
    v_actor
  )
  returning id into v_membership_id;

  insert into public.organization_membership_events (
    membership_id,
    organization_id,
    account_id,
    event_type,
    effective_on,
    actor_account_id,
    source_kind,
    metadata
  )
  values (
    v_membership_id,
    v_organization_id,
    v_actor,
    'membership_recorded',
    pg_catalog.current_date,
    v_actor,
    'system',
    pg_catalog.jsonb_build_object('reason', 'founding_creator')
  );

  -- The creator becomes the provisional President responsible for preparing
  -- the draft. The other mandatory application responsibilities are not
  -- fabricated or assigned to the creator.
  insert into public.organization_office_assignments (
    organization_id,
    account_id,
    office_code,
    assigned_on,
    assigned_by_account_id
  )
  values (
    v_organization_id,
    v_actor,
    'president',
    pg_catalog.current_date,
    v_actor
  );

  perform app_private.write_audit_event(
    v_actor,
    'organization.created',
    'organization',
    v_organization_id,
    'success',
    pg_catalog.jsonb_build_object(
      'verification_status', 'draft',
      'founding_membership_id', v_membership_id,
      'provisional_responsibility', 'president'
    ),
    null
  );

  return v_organization_id;
end;
$$;

create function public.get_my_organizations()
returns table (
  organization_id uuid,
  display_name text,
  legal_name text,
  verification_status text,
  responsibilities text[],
  is_provisional boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    o.id,
    o.display_name,
    o.legal_name,
    o.verification_status,
    pg_catalog.array_agg(distinct a.office_code order by a.office_code),
    o.verification_status <> 'verified'
  from public.organizations o
  join public.organization_memberships m
    on m.organization_id = o.id
   and m.account_id = auth.uid()
   and m.status = 'active'
  join public.organization_office_assignments a
    on a.organization_id = o.id
   and a.account_id = auth.uid()
   and a.status = 'active'
  join public.user_accounts u
    on u.id = auth.uid()
   and u.status = 'active'
  group by o.id, o.display_name, o.legal_name, o.verification_status, o.created_at
  order by o.created_at desc;
$$;

revoke all on function public.get_my_organizations()
  from public, anon, authenticated, service_role;
grant execute on function public.get_my_organizations()
  to authenticated;

comment on function public.get_my_organizations() is
  'Returns only organizations where the authenticated active account has both an active membership and an active application responsibility. No caller-supplied account or organization identifier is accepted.';

commit;
