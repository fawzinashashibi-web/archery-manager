-- Archery Manager V2 — Lot 1
-- Configurable public membership offers and fees for verified organizations.
begin;

create table public.organization_membership_offers (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete restrict,
  label text not null,
  description text,
  amount_cents integer not null,
  currency text not null default 'EUR',
  period_label text not null,
  display_order integer not null default 0,
  is_active boolean not null default true,
  updated_by_account_id uuid not null references public.user_accounts(id) on delete restrict,
  created_at timestamptz not null default pg_catalog.clock_timestamp(),
  updated_at timestamptz not null default pg_catalog.clock_timestamp(),
  constraint organization_membership_offers_label_check
    check (label = pg_catalog.btrim(label) and pg_catalog.char_length(label) between 2 and 80),
  constraint organization_membership_offers_description_check
    check (description is null or pg_catalog.char_length(description) <= 500),
  constraint organization_membership_offers_amount_check
    check (amount_cents between 0 and 10000000),
  constraint organization_membership_offers_currency_check
    check (currency = 'EUR'),
  constraint organization_membership_offers_period_check
    check (period_label = pg_catalog.btrim(period_label) and pg_catalog.char_length(period_label) between 2 and 80),
  constraint organization_membership_offers_order_check
    check (display_order between 0 and 1000)
);
create index organization_membership_offers_public_idx
  on public.organization_membership_offers(organization_id, is_active, display_order, label);
create trigger organization_membership_offers_set_updated_at
before update on public.organization_membership_offers
for each row execute function app_private.set_updated_at();

alter table public.organization_membership_offers enable row level security;
alter table public.organization_membership_offers force row level security;
revoke all on table public.organization_membership_offers from public, anon, authenticated, service_role;

create function public.get_my_organization_membership_offers(p_organization_id uuid)
returns table(offer_id uuid,label text,description text,amount_cents integer,currency text,period_label text,display_order integer,is_active boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists(
    select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
  ) or not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Organization membership offer access denied' using errcode='42501';
  end if;
  return query
    select f.id,f.label,f.description,f.amount_cents,f.currency,f.period_label,f.display_order,f.is_active
    from public.organization_membership_offers f
    where f.organization_id=p_organization_id
    order by f.display_order,f.label,f.id;
end;
$$;

create function public.get_public_organization_membership_offers(p_organization_id uuid)
returns table(offer_id uuid,label text,description text,amount_cents integer,currency text,period_label text,display_order integer)
language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid();
begin
  if v_actor is null or not exists(
    select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
  ) then
    raise exception 'An active personal account is required' using errcode='42501';
  end if;
  return query
    select f.id,f.label,f.description,f.amount_cents,f.currency,f.period_label,f.display_order
    from public.organization_membership_offers f
    join public.organizations o on o.id=f.organization_id
    where f.organization_id=p_organization_id and f.is_active and o.verification_status='verified'
    order by f.display_order,f.label,f.id;
end;
$$;

create function public.save_organization_membership_offer(
  p_organization_id uuid,p_offer_id uuid,p_label text,p_description text,
  p_amount_cents integer,p_period_label text,p_display_order integer,p_is_active boolean
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid := auth.uid(); v_id uuid;
begin
  if v_actor is null or not exists(
    select 1 from public.user_accounts u where u.id=v_actor and u.status='active'
  ) or not app_private.organization_actor_has_presidential_authority(p_organization_id) then
    raise exception 'Organization membership offer update denied' using errcode='42501';
  end if;
  if p_label is null or pg_catalog.char_length(pg_catalog.btrim(p_label)) not between 2 and 80
    or (p_description is not null and pg_catalog.char_length(p_description)>500)
    or p_amount_cents is null or p_amount_cents not between 0 and 10000000
    or p_period_label is null or pg_catalog.char_length(pg_catalog.btrim(p_period_label)) not between 2 and 80
    or p_display_order is null or p_display_order not between 0 and 1000
    or p_is_active is null then
    raise exception 'Invalid membership offer values' using errcode='22023';
  end if;
  if p_offer_id is null then
    insert into public.organization_membership_offers(
      organization_id,label,description,amount_cents,period_label,display_order,is_active,updated_by_account_id
    ) values (
      p_organization_id,pg_catalog.btrim(p_label),nullif(pg_catalog.btrim(p_description), ''),
      p_amount_cents,pg_catalog.btrim(p_period_label),p_display_order,p_is_active,v_actor
    ) returning id into v_id;
  else
    update public.organization_membership_offers set
      label=pg_catalog.btrim(p_label),
      description=nullif(pg_catalog.btrim(p_description), ''),
      amount_cents=p_amount_cents,
      period_label=pg_catalog.btrim(p_period_label),
      display_order=p_display_order,
      is_active=p_is_active,
      updated_by_account_id=v_actor
    where id=p_offer_id and organization_id=p_organization_id
    returning id into v_id;
    if not found then raise exception 'Membership offer not found' using errcode='P0002'; end if;
  end if;
  perform app_private.write_audit_event(v_actor,'organization.membership_offer_saved',
    'organization',p_organization_id,'success',
    pg_catalog.jsonb_build_object('offer_id',v_id,'active',p_is_active,'amount_cents',p_amount_cents),null);
  return v_id;
end;
$$;

revoke all on function public.get_my_organization_membership_offers(uuid) from public,anon,authenticated,service_role;
revoke all on function public.get_public_organization_membership_offers(uuid) from public,anon,authenticated,service_role;
revoke all on function public.save_organization_membership_offer(uuid,uuid,text,text,integer,text,integer,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.get_my_organization_membership_offers(uuid) to authenticated;
grant execute on function public.get_public_organization_membership_offers(uuid) to authenticated;
grant execute on function public.save_organization_membership_offer(uuid,uuid,text,text,integer,text,integer,boolean)
  to authenticated;

comment on table public.organization_membership_offers is
  'Organization-configured public membership categories and fees. Amounts are informational; payment collection and admission are separate workflows.';
comment on function public.get_public_organization_membership_offers(uuid) is
  'Returns active membership offers only for a verified organization and an active authenticated account.';
commit;
