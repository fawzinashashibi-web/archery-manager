-- Extend the private Archer inventory to include standalone accessories.
begin;

alter table public.archer_equipment_items
  drop constraint archer_equipment_items_item_type_check;

alter table public.archer_equipment_items
  add constraint archer_equipment_items_item_type_check
  check (item_type in ('bow', 'arrow_set', 'accessory'));

comment on column public.archer_equipment_items.item_type is
  'Private inventory category: bow, arrow_set, or accessory.';

commit;
