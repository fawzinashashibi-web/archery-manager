-- Archery Manager V2
-- Lot 1 / Foundation — expose the authenticated entity-creation RPCs safely.
--
-- app_private is intentionally not an API-exposed schema. The public wrappers
-- below are the only PostgREST entry points; the underlying implementation
-- remains private and continues to derive the actor from auth.uid().

begin;

create function public.create_organization(
  p_display_name text,
  p_legal_name text default null
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select app_private.create_organization(p_display_name, p_legal_name);
$$;

create function public.create_federation(
  p_display_name text,
  p_legal_name text default null
)
returns uuid
language sql
security definer
set search_path = ''
as $$
  select app_private.create_federation(p_display_name, p_legal_name);
$$;

revoke all on function public.create_organization(text, text)
  from public, anon, authenticated, service_role;
revoke all on function public.create_federation(text, text)
  from public, anon, authenticated, service_role;

grant execute on function public.create_organization(text, text)
  to authenticated;
grant execute on function public.create_federation(text, text)
  to authenticated;

-- The client does not need schema-level access to implementation functions.
revoke usage on schema app_private from authenticated;

comment on function public.create_organization(text, text) is
  'Authenticated PostgREST entry point. The actor is derived server-side from auth.uid().';
comment on function public.create_federation(text, text) is
  'Authenticated PostgREST entry point. The actor is derived server-side from auth.uid().';

commit;
