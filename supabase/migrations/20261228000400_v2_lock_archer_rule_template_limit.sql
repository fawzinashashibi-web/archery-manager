begin;

-- Serialize new template creation per Archer account so concurrent requests
-- cannot both pass the 50-template count check.
create function public.enforce_archer_training_rule_template_limit()
returns trigger
language plpgsql
security definer
set search_path=''
as $$
declare
  v_count integer;
begin
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(new.account_id::text, 0)
  );

  select pg_catalog.count(*) into v_count
  from public.archer_training_rule_templates t
  where t.account_id=new.account_id;

  if v_count >= 50 then
    raise exception 'The personal rule template limit has been reached'
      using errcode='22023';
  end if;

  return new;
end;
$$;

create trigger archer_training_rule_templates_limit_before_insert
before insert on public.archer_training_rule_templates
for each row
execute function public.enforce_archer_training_rule_template_limit();

revoke all on function public.enforce_archer_training_rule_template_limit() from public,anon,authenticated,service_role;

commit;
