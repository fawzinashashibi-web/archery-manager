-- Lot 1: notify the independent second reporter and both sides of the outcome.
begin;

create function app_private.resolve_board_change_second_reporter(p_organization_id uuid)
returns table(account_id uuid, reporter_role text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_president uuid;
  v_secretary uuid;
  v_secretary_assignment uuid;
  v_treasurer uuid;
  v_treasurer_assignment uuid;
  v_candidate uuid;
begin
  select a.account_id into v_president
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id and u.status = 'active'
  join public.organization_memberships m
    on m.organization_id = a.organization_id and m.account_id = a.account_id
   and m.status = 'active' and m.joined_on <= current_date
  where a.organization_id = p_organization_id
    and a.office_code = 'president' and a.status = 'active'
    and a.assigned_on <= current_date;

  select a.id, a.account_id into v_secretary_assignment, v_secretary
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id and u.status = 'active'
  join public.organization_memberships m
    on m.organization_id = a.organization_id and m.account_id = a.account_id
   and m.status = 'active' and m.joined_on <= current_date
  where a.organization_id = p_organization_id
    and a.office_code = 'secretary' and a.status = 'active'
    and a.assigned_on <= current_date
    and app_private.has_organization_member_space_access(p_organization_id, a.account_id);

  if v_president is null or v_secretary is null then return; end if;

  if v_secretary <> v_president then
    return query select v_secretary, 'secretary'::text;
    return;
  end if;

  select d.adjunct_account_id into v_candidate
  from public.organization_adjunct_delegations d
  join public.organization_adjunct_activations activation
    on activation.delegation_id = d.id
   and activation.starts_at <= pg_catalog.statement_timestamp()
   and (activation.ends_at is null or activation.ends_at > pg_catalog.statement_timestamp())
  join public.user_accounts u on u.id = d.adjunct_account_id and u.status = 'active'
  join public.organization_memberships m
    on m.organization_id = d.organization_id and m.account_id = d.adjunct_account_id
   and m.status = 'active' and m.joined_on <= current_date
  where d.organization_id = p_organization_id
    and d.titular_assignment_id = v_secretary_assignment
    and d.status = 'active' and d.assigned_on <= current_date
    and app_private.has_organization_member_space_access(p_organization_id, d.adjunct_account_id)
  limit 1;

  if v_candidate is not null then
    return query select v_candidate, 'secretary_adjunct'::text;
    return;
  end if;

  select a.id, a.account_id into v_treasurer_assignment, v_treasurer
  from public.organization_office_assignments a
  join public.user_accounts u on u.id = a.account_id and u.status = 'active'
  join public.organization_memberships m
    on m.organization_id = a.organization_id and m.account_id = a.account_id
   and m.status = 'active' and m.joined_on <= current_date
  where a.organization_id = p_organization_id
    and a.office_code = 'treasurer' and a.status = 'active'
    and a.assigned_on <= current_date
    and app_private.has_organization_member_space_access(p_organization_id, a.account_id);

  if v_treasurer is not null then
    return query select v_treasurer, 'treasurer'::text;
    return;
  end if;

  select d.adjunct_account_id into v_candidate
  from public.organization_adjunct_delegations d
  join public.organization_adjunct_activations activation
    on activation.delegation_id = d.id
   and activation.starts_at <= pg_catalog.statement_timestamp()
   and (activation.ends_at is null or activation.ends_at > pg_catalog.statement_timestamp())
  join public.organization_office_assignments titular
    on titular.id = d.titular_assignment_id
   and titular.office_code = 'treasurer' and titular.status = 'active'
   and titular.assigned_on <= current_date
  join public.user_accounts u on u.id = d.adjunct_account_id and u.status = 'active'
  join public.organization_memberships m
    on m.organization_id = d.organization_id and m.account_id = d.adjunct_account_id
   and m.status = 'active' and m.joined_on <= current_date
  where d.organization_id = p_organization_id
    and d.status = 'active' and d.assigned_on <= current_date
    and app_private.has_organization_member_space_access(p_organization_id, d.adjunct_account_id)
  limit 1;

  if v_candidate is not null then
    return query select v_candidate, 'treasurer_adjunct'::text;
  end if;
end;
$$;

revoke all on function app_private.resolve_board_change_second_reporter(uuid)
  from public, anon, authenticated, service_role;

create function app_private.notify_board_change_second_reporter()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_organization_id uuid;
  v_recipient uuid;
  v_role text;
  v_organization_name text;
begin
  if new.reporter_role <> 'president' then return new; end if;

  select c.organization_id into v_organization_id
  from public.organization_board_change_cycles c
  where c.id = new.cycle_id;

  select r.account_id, r.reporter_role
    into v_recipient, v_role
  from app_private.resolve_board_change_second_reporter(v_organization_id) r;

  if v_recipient is null or v_recipient = new.reporter_account_id then
    return new;
  end if;

  select o.display_name into v_organization_name
  from public.organizations o where o.id = v_organization_id;

  insert into public.user_notifications(
    recipient_account_id, notification_type, title, body,
    resource_type, resource_id, metadata
  ) values (
    v_recipient,
    'organization.board_change_report_requested',
    'Déclaration indépendante de changement de bureau attendue',
    'Le Président a transmis sa déclaration de changement de bureau. Vous êtes la seconde personne habilitée à transmettre une déclaration indépendante. Vous ne pourrez pas consulter la déclaration du Président avant d’envoyer la vôtre.',
    'organization_board_change_cycle',
    new.cycle_id,
    pg_catalog.jsonb_build_object(
      'organization_id', v_organization_id,
      'organization_name', coalesce(v_organization_name, 'Organisation'),
      'required_reporter_role', v_role
    )
  );

  return new;
end;
$$;

revoke all on function app_private.notify_board_change_second_reporter()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_reports_notify_second_reporter
after insert on public.organization_board_change_reports
for each row execute function app_private.notify_board_change_second_reporter();

create function app_private.notify_board_change_cycle_outcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_body text;
  v_organization_name text;
begin
  if old.status <> 'awaiting_confirmation'
    or new.status not in ('confirmed', 'divergent') then
    return new;
  end if;

  select o.display_name into v_organization_name
  from public.organizations o where o.id = new.organization_id;

  if new.status = 'confirmed' then
    v_title := 'Changement de bureau confirmé';
    v_body := 'Les deux déclarations indépendantes concordent. La composition statutaire déclarée a été confirmée dans Archery Manager.';
  else
    v_title := 'Déclarations de changement de bureau divergentes';
    v_body := 'Les deux déclarations indépendantes ne concordent pas. Les deux déclarations restent conservées dans l’historique ; le Président peut ouvrir une nouvelle procédure.';
  end if;

  insert into public.user_notifications(
    recipient_account_id, notification_type, title, body,
    resource_type, resource_id, metadata
  )
  select distinct recipients.account_id,
    case when new.status = 'confirmed'
      then 'organization.board_change_confirmed'
      else 'organization.board_change_divergent'
    end,
    v_title,
    v_body,
    'organization_board_change_cycle',
    new.id,
    pg_catalog.jsonb_build_object(
      'organization_id', new.organization_id,
      'organization_name', coalesce(v_organization_name, 'Organisation'),
      'outcome', new.status
    )
  from (
    select r.reporter_account_id as account_id
    from public.organization_board_change_reports r
    where r.cycle_id = new.id
    union
    select new.confirmed_president_account_id
    where new.status = 'confirmed'
  ) recipients
  where recipients.account_id is not null;

  return new;
end;
$$;

revoke all on function app_private.notify_board_change_cycle_outcome()
  from public, anon, authenticated, service_role;

create trigger organization_board_change_cycles_notify_outcome
after update of status on public.organization_board_change_cycles
for each row execute function app_private.notify_board_change_cycle_outcome();

commit;
