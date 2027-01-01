-- pgTAP contract for Organization functional responsibilities and inventory foundations.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(17);
select extensions.ok(
  pg_catalog.to_regclass('public.organization_functional_responsibilities') is not null
  and pg_catalog.to_regclass('public.organization_functional_responsibility_assignments') is not null,
  'functional responsibilities and their separate person assignments are stored independently'
);
select extensions.ok(
  pg_catalog.to_regclass('public.organization_inventory_items') is not null
  and pg_catalog.to_regclass('public.organization_inventory_responsibility_permissions') is not null,
  'inventory items and responsibility-based permissions have dedicated tables'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid) like '%archery_equipment%'
    and pg_catalog.pg_get_constraintdef(oid) like '%workshop_equipment%'
    and pg_catalog.pg_get_constraintdef(oid) like '%targets_supports%'
   from pg_catalog.pg_constraint where conrelid='public.organization_inventory_items'::regclass
     and conname='organization_inventory_items_category_check'),
  'the three approved inventory categories are supported'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid) like '%private%'
    and pg_catalog.pg_get_constraintdef(oid) like '%protected%'
    and pg_catalog.pg_get_constraintdef(oid) like '%public%'
   from pg_catalog.pg_constraint where conrelid='public.organization_inventory_items'::regclass
     and conname='organization_inventory_items_visibility_check'),
  'inventory visibility supports private, protected and public'
);
select extensions.ok(
  (select attnotnull and atthasdef
   from pg_catalog.pg_attribute
   where attrelid='public.organization_inventory_items'::regclass and attname='details'),
  'category-specific details default to an empty object and are optional to provide'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid) like '%read%'
    and pg_catalog.pg_get_constraintdef(oid) like '%edit%'
    and pg_catalog.pg_get_constraintdef(oid) like '%read_edit%'
   from pg_catalog.pg_constraint where conrelid='public.organization_inventory_responsibility_permissions'::regclass
     and conname='organization_inventory_responsibility_permissions_level_check'),
  'permissions distinguish read, edit and read_edit'
);
select extensions.ok(
  (select pg_catalog.pg_get_indexdef(indexrelid) like '%WHERE (ended_on IS NULL)%'
   from pg_catalog.pg_index
   where indexrelid='public.organization_functional_responsibility_assignments_active_unique'::regclass),
  'the same person cannot receive a duplicate active assignment to one responsibility'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid) like '%responsibility_id%'
   from pg_catalog.pg_constraint where conrelid='public.organization_inventory_responsibility_permissions'::regclass
     and conname='organization_inventory_responsibility_permissions_unique'),
  'each responsibility has at most one permission level per inventory category'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class where oid='public.organization_inventory_items'::regclass),
  'inventory items enforce row-level security'
);
select extensions.ok(
  (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class where oid='public.organization_functional_responsibilities'::regclass)
  and (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class where oid='public.organization_functional_responsibility_assignments'::regclass)
  and (select relrowsecurity and relforcerowsecurity
   from pg_catalog.pg_class where oid='public.organization_inventory_responsibility_permissions'::regclass),
  'responsibility definitions, assignments and grants enforce row-level security'
);
select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated','public.organization_inventory_items','SELECT')
  and not pg_catalog.has_table_privilege('anon','public.organization_inventory_items','SELECT'),
  'clients cannot bypass scoped inventory access through direct table reads'
);
select extensions.ok(
  not pg_catalog.has_table_privilege('authenticated','public.organization_inventory_items','INSERT')
  and not pg_catalog.has_table_privilege('authenticated','public.organization_inventory_items','UPDATE')
  and not pg_catalog.has_table_privilege('authenticated','public.organization_inventory_items','DELETE'),
  'clients cannot bypass inventory write authorization through direct table writes'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef('app_private.has_organization_inventory_permission(uuid,text,text)'::regprocedure)
    like '%organization_functional_responsibility_assignments%'
    and pg_catalog.pg_get_functiondef('app_private.has_organization_inventory_permission(uuid,text,text)'::regprocedure)
    like '%organization_inventory_responsibility_permissions%'
    and pg_catalog.pg_get_functiondef('app_private.has_organization_inventory_permission(uuid,text,text)'::regprocedure)
    like '%organization_actor_has_presidential_authority%'
    and pg_catalog.pg_get_functiondef('app_private.has_organization_inventory_permission(uuid,text,text)'::regprocedure)
    like '%has_secretary_membership_admin_authority%'),
  'inventory authorization follows functional assignments, President authority and Secretary read access'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid) like '%char_length%'
   from pg_catalog.pg_constraint where conrelid='public.organization_inventory_items'::regclass
     and conname='organization_inventory_items_name_check')
  and (select pg_catalog.pg_get_constraintdef(oid) like '%char_length%'
   from pg_catalog.pg_constraint where conrelid='public.organization_inventory_items'::regclass
     and conname='organization_inventory_items_description_check'),
  'name and description are required and length-validated'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid) like '%is_custom%'
   from pg_catalog.pg_constraint where conrelid='public.organization_functional_responsibilities'::regclass
     and conname='organization_functional_responsibilities_origin_check'),
  'built-in and custom functional responsibilities remain distinguishable'
);
select extensions.ok(
  (select pg_catalog.pg_get_constraintdef(oid) like '%active%'
   from pg_catalog.pg_constraint where conrelid='public.organization_functional_responsibilities'::regclass
     and conname='organization_functional_responsibilities_status_check'),
  'functional responsibilities can be deactivated without deleting history'
);
select extensions.ok(
  pg_catalog.has_function_privilege('service_role','app_private.has_organization_inventory_permission(uuid,text,text)','EXECUTE') is false,
  'the internal inventory permission helper is not exposed as an executable client API'
);
select * from extensions.finish();
rollback;
