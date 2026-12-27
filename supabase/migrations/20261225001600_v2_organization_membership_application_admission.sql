-- Close the admission application when the Secretary records the resulting membership.
begin;
alter table public.organization_membership_applications
  drop constraint organization_membership_applications_status_check;
alter table public.organization_membership_applications
  add constraint organization_membership_applications_status_check
  check (status in ('submitted','approved','refused','withdrawn','admitted'));

create function app_private.close_admitted_membership_application()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.organization_membership_applications
    set status='admitted'
    where id=(
      select a.id from public.organization_membership_applications a
      where a.organization_id=new.organization_id and a.account_id=new.account_id
        and a.status='approved'
      order by a.decided_at desc,a.submitted_at desc,a.id desc
      limit 1
    );
  return new;
end;
$$;
revoke all on function app_private.close_admitted_membership_application() from public,anon,authenticated,service_role;
create trigger organization_membership_close_application_after_admission
after insert on public.organization_memberships
for each row execute function app_private.close_admitted_membership_application();
comment on function app_private.close_admitted_membership_application() is
  'Moves the approved application to admitted when the Secretary records the corresponding active membership, freeing the applicant to apply again after a later resignation.';
commit;
