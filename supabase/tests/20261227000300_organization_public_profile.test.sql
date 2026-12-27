-- Public organization profile privacy and ownership contract.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(7);

select extensions.ok(
  pg_catalog.has_function_privilege('anon','public.get_public_organization_profile(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.get_my_organization_public_profile(uuid)','EXECUTE')
  and not pg_catalog.has_function_privilege('anon','public.save_my_organization_public_profile(uuid,text,text,text,text,text,text,text,text,text,boolean,boolean,boolean)','EXECUTE'),
  'anonymous users can only call the public read RPC'
);
select extensions.ok(
  not pg_catalog.has_table_privilege('anon','public.organization_public_profiles','SELECT')
  and not pg_catalog.has_table_privilege('authenticated','public.organization_public_profiles','SELECT'),
  'profile table is not directly readable by browser roles'
);
select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname='get_public_organization_profile'),
  'public profile RPC is SECURITY DEFINER with empty search_path'
);
select extensions.ok(
  (select p.prosecdef and p.proconfig @> array['search_path=""']
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname='save_my_organization_public_profile'),
  'save RPC is SECURITY DEFINER with empty search_path'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef(p.oid) like '%o.verification_status = ''verified''%'
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname='get_public_organization_profile'),
  'public reads are restricted to verified organizations'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef(p.oid) like '%p.phone_is_public%'
     and pg_catalog.pg_get_functiondef(p.oid) like '%p.website_is_public%'
     and pg_catalog.pg_get_functiondef(p.oid) like '%p.description_is_public%'
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname='get_public_organization_profile'),
  'optional contacts are independently controlled'
);
select extensions.ok(
  (select pg_catalog.pg_get_functiondef(p.oid) like '%organization_actor_has_presidential_authority%'
   from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname='save_my_organization_public_profile'),
  'only presidential authority can edit public identity'
);

select * from extensions.finish();
rollback;
