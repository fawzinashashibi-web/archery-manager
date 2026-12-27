-- Private equipment inventory for the authenticated Archer account.
begin;

create table public.archer_equipment_items (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.user_accounts(id) on delete cascade,
  item_type text not null check (item_type in ('bow', 'arrow_set')),
  label text not null check (char_length(btrim(label)) between 1 and 120),
  details jsonb not null default '{}'::jsonb
    check (jsonb_typeof(details) = 'object' and pg_column_size(details) <= 12000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index archer_equipment_items_owner_type_idx
  on public.archer_equipment_items(account_id, item_type, created_at);

comment on table public.archer_equipment_items is
  'Private equipment inventory owned by one personal Archer account; never visible to organizations by default.';

create trigger archer_equipment_items_set_updated_at
before update on public.archer_equipment_items
for each row execute function app_private.set_updated_at();

alter table public.archer_equipment_items enable row level security;
alter table public.archer_equipment_items force row level security;
revoke all on table public.archer_equipment_items from public, anon, authenticated, service_role;

create function public.get_my_archer_equipment()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare v_actor uuid; v_status public.user_account_status; v_result jsonb;
begin
  v_actor := auth.uid();
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id = v_actor;
  if not found or v_status <> 'active' then raise exception 'An active personal account is required' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', e.id, 'item_type', e.item_type, 'label', e.label, 'details', e.details,
    'created_at', e.created_at, 'updated_at', e.updated_at
  ) order by e.created_at, e.id), '[]'::jsonb)
  into v_result from public.archer_equipment_items e where e.account_id = v_actor;
  return v_result;
end;
$$;

create function public.save_my_archer_equipment_item(
  p_item_type text, p_label text, p_details jsonb default '{}'::jsonb, p_item_id uuid default null
)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid; v_status public.user_account_status; v_id uuid; v_label text; v_details jsonb;
begin
  v_actor := auth.uid();
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id = v_actor;
  if not found or v_status <> 'active' then raise exception 'An active personal account is required' using errcode = '42501'; end if;
  v_label := btrim(coalesce(p_label, ''));
  v_details := coalesce(p_details, '{}'::jsonb);
  if p_item_type not in ('bow', 'arrow_set')
    or char_length(v_label) < 1 or char_length(v_label) > 120
    or jsonb_typeof(v_details) <> 'object' or pg_column_size(v_details) > 12000
  then raise exception 'Invalid equipment item' using errcode = '22023'; end if;

  if p_item_id is null then
    insert into public.archer_equipment_items(account_id,item_type,label,details)
    values(v_actor,p_item_type,v_label,v_details) returning id into v_id;
  else
    update public.archer_equipment_items
      set label=v_label, details=v_details
      where id=p_item_id and account_id=v_actor and item_type=p_item_type
      returning id into v_id;
    if v_id is null then raise exception 'Equipment item not found' using errcode = '42501'; end if;
  end if;
  return v_id;
end;
$$;

create function public.delete_my_archer_equipment_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_actor uuid; v_status public.user_account_status; v_deleted integer;
begin
  v_actor := auth.uid();
  if v_actor is null then raise exception 'Authentication required' using errcode = '28000'; end if;
  select ua.status into v_status from public.user_accounts ua where ua.id = v_actor;
  if not found or v_status <> 'active' then raise exception 'An active personal account is required' using errcode = '42501'; end if;
  delete from public.archer_equipment_items where id=p_item_id and account_id=v_actor;
  get diagnostics v_deleted = row_count;
  if v_deleted = 0 then raise exception 'Equipment item not found' using errcode = '42501'; end if;
end;
$$;

revoke all on function public.get_my_archer_equipment() from public, anon, authenticated, service_role;
revoke all on function public.save_my_archer_equipment_item(text,text,jsonb,uuid) from public, anon, authenticated, service_role;
revoke all on function public.delete_my_archer_equipment_item(uuid) from public, anon, authenticated, service_role;
grant execute on function public.get_my_archer_equipment() to authenticated;
grant execute on function public.save_my_archer_equipment_item(text,text,jsonb,uuid) to authenticated;
grant execute on function public.delete_my_archer_equipment_item(uuid) to authenticated;
commit;
