begin;
select plan(3);
select extensions.has_function('public','can_edit_organization_inventory',array['uuid','text'],'Capability RPC exists');
select ok(has_function_privilege('authenticated','public.can_edit_organization_inventory(uuid,text)','EXECUTE'),'Authenticated users can query their own edit capability');
select ok(not has_function_privilege('anon','public.can_edit_organization_inventory(uuid,text)','EXECUTE'),'Anonymous users cannot query edit capability');
select * from finish();
rollback;
