begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(4);
select extensions.ok(pg_catalog.has_function_privilege('authenticated','public.update_organization_activity(uuid,uuid,text,text,text,text,timestamp without time zone,timestamp without time zone)','EXECUTE'),'authenticated may call the update RPC');
select extensions.ok(not pg_catalog.has_function_privilege('anon','public.update_organization_activity(uuid,uuid,text,text,text,text,timestamp without time zone,timestamp without time zone)','EXECUTE'),'anonymous may not call the update RPC');
select extensions.ok(pg_catalog.pg_get_functiondef('public.update_organization_activity(uuid,uuid,text,text,text,text,timestamp without time zone,timestamp without time zone)'::regprocedure) like '%organization_actor_has_presidential_authority%','only presidential authority may update shared activities');
select extensions.ok(pg_catalog.pg_get_functiondef('public.update_organization_activity(uuid,uuid,text,text,text,text,timestamp without time zone,timestamp without time zone)'::regprocedure) like '%status=''scheduled''%','only scheduled activities may be updated');
select * from extensions.finish();
rollback;
