-- Archery Manager V2
-- Enforce the validated maximum of one active adjunct per titular office.
--
-- A Secretary may have at most one Secretary Adjunct and a Treasurer may
-- have at most one Treasurer Adjunct. The unique titular assignment is the
-- stable key: it also prevents concurrent requests from appointing two people.

begin;

do $$
begin
  if exists (
    select 1
    from public.organization_adjunct_delegations
    where status = 'active'
    group by titular_assignment_id
    having count(*) > 1
  ) then
    raise exception 'Cannot enforce one active adjunct per titular assignment: duplicate active appointments already exist';
  end if;
end;
$$;

drop index if exists public.organization_adjunct_delegations_one_active_pair_idx;

create unique index organization_adjunct_delegations_one_active_per_titular_idx
  on public.organization_adjunct_delegations (titular_assignment_id)
  where status = 'active';

comment on index public.organization_adjunct_delegations_one_active_per_titular_idx is
  'Enforces at most one active adjunct for each active Secretary or Treasurer assignment.';

commit;
