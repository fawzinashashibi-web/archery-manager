-- Keep the private equipment RPC aligned with the accessory category added to the inventory table.
begin;

create or replace function public.save_my_archer_equipment_item(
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
  if p_item_type not in ('bow', 'arrow_set', 'accessory')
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

comment on function public.save_my_archer_equipment_item(text,text,jsonb,uuid) is
  'Saves a private Archer equipment item; supported categories are bow, arrow_set, and accessory.';

revoke all on function public.save_my_archer_equipment_item(text,text,jsonb,uuid) from public,anon,authenticated,service_role;
grant execute on function public.save_my_archer_equipment_item(text,text,jsonb,uuid) to authenticated;

commit;
