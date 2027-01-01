-- Clarify the governance boundary: this register grants application
-- responsibilities. It is not the statutory board register. The independent
-- statutory composition is retained in the board-change confirmation snapshot.

begin;

comment on table public.organization_office_assignments is
  'Historical Archery Manager application-responsibility assignments for an organization. These assignments grant scoped application access; they are not statutory offices or the statutory board composition.';

comment on column public.organization_office_assignments.office_code is
  'Application responsibility code: president, secretary, treasurer, it_manager or vice_president. The code controls application permissions and does not attest to a statutory mandate.';

comment on column public.organization_office_assignments.assigned_by_account_id is
  'Account that recorded the application-responsibility assignment after the required authorization checks. This field does not establish a statutory officeholder.';

comment on table public.organization_office_assignment_events is
  'Append-only history of application-responsibility assignments and their termination. It is not the statutory board history.';

comment on table public.organization_adjunct_delegations is
  'Application-rights delegation by an active Secretary or Treasurer to their Secretary Adjunct or Treasurer Adjunct. This is not a statutory office assignment and grants no collegial decision authority.';

comment on table public.organization_board_change_cycles is
  'Independent two-person confirmation workflow for the statutory board composition. The confirmed_board_composition field is the immutable-by-workflow snapshot; application responsibilities remain in their separate register.';

comment on column public.organization_board_change_cycles.confirmed_board_composition is
  'Confirmed statutory board-composition snapshot submitted independently by both reporters. It does not update application-responsibility assignments.';

commit;
