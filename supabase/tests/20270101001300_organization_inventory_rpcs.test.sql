-- pgTAP contract for Organization inventory RPC exposure and visibility rules.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(8);
select extensions.ok(to_regprocedure('public.list_organization_inventory(uuid,text)') is not null,
  'inventory listing RPC exists');
select extensions.ok(to_regprocedure('public.create_organization_inventory_item(uuid,text,text,text,text,jsonb)') is not null,
  'inventory creation RPC exists');
select extensions.ok(to_regprocedure('public.update_organization_inventory_item(uuid,uuid,text,text,text,jsonb)') is not null,
  'inventory update RPC exists');
select extensions.ok(to_regprocedure('public.delete_organization_inventory_item(uuid,uuid)') is not null,
  'inventory deletion RPC exists');
select extensions.ok(has_function_privilege('anon','public.list_organization_inventory(uuid,text)','EXECUTE')
  and has_function_privilege('authenticated','public.list_organization_inventory(uuid,text)','EXECUTE'),
  'public and authenticated users can call the visibility-filtered listing');
select extensions.ok(not has_function_privilege('anon','public.create_organization_inventory_item(uuid,text,text,text,text,jsonb)','EXECUTE')
  and has_function_privilege('authenticated','public.create_organization_inventory_item(uuid,text,text,text,text,jsonb)','EXECUTE'),
  'only authenticated users can invoke inventory creation');
select extensions.ok(not has_function_privilege('anon','public.update_organization_inventory_item(uuid,uuid,text,text,text,jsonb)','EXECUTE')
  and has_function_privilege('authenticated','public.update_organization_inventory_item(uuid,uuid,text,text,text,jsonb)','EXECUTE'),
  'only authenticated users can invoke inventory updates');
select extensions.ok(not has_function_privilege('anon','public.delete_organization_inventory_item(uuid,uuid)','EXECUTE')
  and has_function_privilege('authenticated','public.delete_organization_inventory_item(uuid,uuid)','EXECUTE'),
  'only authenticated users can invoke inventory deletion');
select * from extensions.finish();
rollback;
