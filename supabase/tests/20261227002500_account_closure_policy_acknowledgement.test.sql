-- pgTAP contract for explicit acceptance of the account closure policy.
begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(5);

insert into auth.users(
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
 ('53000000-0000-4000-8000-000000000091','authenticated','authenticated',
  'policy-accepted@example.test','x',now(),'{}',
  '{"account_closure_policy_version":"v1-2026-12-27"}',now(),now()),
 ('53000000-0000-4000-8000-000000000092','authenticated','authenticated',
  'policy-not-accepted@example.test','x',now(),'{}','{}',now(),now());

select extensions.is(
 (select closure_policy_version from public.user_accounts
  where id='53000000-0000-4000-8000-000000000091'),
 'v1-2026-12-27',
 'the accepted policy version is copied from signup metadata'
);
select extensions.ok(
 (select closure_policy_accepted_at is not null from public.user_accounts
  where id='53000000-0000-4000-8000-000000000091'),
 'the server records the signup acceptance timestamp'
);
select extensions.ok(
 (select closure_policy_version is null and closure_policy_accepted_at is null
  from public.user_accounts where id='53000000-0000-4000-8000-000000000092'),
 'accounts without an explicit acceptance are not marked as having accepted'
);
select extensions.ok(
 pg_catalog.has_function_privilege('authenticated','public.request_account_closure(boolean)','EXECUTE')
 and not pg_catalog.has_function_privilege('anon','public.request_account_closure(boolean)','EXECUTE')
 and not pg_catalog.has_function_privilege('authenticated','public.request_account_closure_without_acknowledgement()','EXECUTE'),
 'only authenticated users can call the acknowledgement-gated closure RPC'
);
select extensions.ok(
 exists(select 1 from pg_catalog.pg_attribute
  where attrelid='public.account_closure_requests'::regclass
   and attname='policy_acknowledged_at' and not attisdropped),
 'closure requests preserve the second acknowledgement timestamp'
);

select * from extensions.finish();
rollback;
