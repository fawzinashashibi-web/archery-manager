-- Allow the terminal admitted state to retain the application decision timestamp.
begin;
alter table public.organization_membership_applications
  drop constraint organization_membership_applications_lifecycle_check;
alter table public.organization_membership_applications
  add constraint organization_membership_applications_lifecycle_check
  check (
    (status='submitted' and decided_at is null and withdrawn_at is null)
    or (status in ('approved','refused','admitted') and decided_at is not null and withdrawn_at is null)
    or (status='withdrawn' and decided_at is null and withdrawn_at is not null)
  );
commit;
