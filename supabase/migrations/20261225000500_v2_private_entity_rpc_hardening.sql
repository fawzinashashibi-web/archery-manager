-- Archery Manager V2
-- Lot 1 / Foundation — close direct privileges on private entity implementations.
-- The only browser-facing entry points are the public wrappers from migration 0004.

begin;

revoke all on function app_private.create_organization(text, text)
  from public, anon, authenticated, service_role;
revoke all on function app_private.create_federation(text, text)
  from public, anon, authenticated, service_role;

revoke usage on schema app_private from authenticated;

commit;
