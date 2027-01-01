/** Organization application queue for presidential and effective Secretary authorities; records prior collegial decisions. */
export interface MembershipApplicationAdminRpcError { message: string; code?: string }
export interface MembershipApplicationAdminRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: MembershipApplicationAdminRpcError | null;
  }>;
}
export class MembershipApplicationAdminError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "MembershipApplicationAdminError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export interface PendingOrganizationApplication {
  applicationId: string;
  applicantAccountId: string;
  applicantEmail: string | null;
  submittedAt: string;
  selectedOfferLabel: string | null;
  selectedOfferAmountCents: number | null;
  selectedOfferCurrency: "EUR" | null;
  selectedOfferPeriodLabel: string | null;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function call(client: MembershipApplicationAdminRpcClient, name: string, args?: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new MembershipApplicationAdminError(result.error.message, result.error.code);
  return result.data;
}
function date(value: string, field: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new MembershipApplicationAdminError(`${field} must be a valid ISO date`);
  }
}
export async function canManageOrganizationMembershipApplications(
  client: MembershipApplicationAdminRpcClient,
  organizationId: string,
): Promise<boolean> {
  if (!UUID.test(organizationId)) throw new MembershipApplicationAdminError("organizationId must be a valid UUID");
  const result = await call(client, "can_manage_organization_membership_applications", {
    p_organization_id: organizationId,
  });
  if (typeof result !== "boolean") {
    throw new MembershipApplicationAdminError("The membership-administration capability RPC returned invalid data");
  }
  return result;
}
export async function listPendingOrganizationApplications(
  client: MembershipApplicationAdminRpcClient, organizationId: string,
): Promise<PendingOrganizationApplication[]> {
  if (!UUID.test(organizationId)) throw new MembershipApplicationAdminError("organizationId must be a valid UUID");
  const result = await call(client, "get_organization_membership_application_queue", {
    p_organization_id: organizationId,
  });
  if (!Array.isArray(result)) throw new MembershipApplicationAdminError("The organization application queue RPC returned an invalid list");
  return result.map((item) => {
    if (!isRecord(item) ||
      typeof item.application_id !== "string" || !UUID.test(item.application_id) ||
      typeof item.applicant_account_id !== "string" || !UUID.test(item.applicant_account_id) ||
      !(item.applicant_email === null || (typeof item.applicant_email === "string" && item.applicant_email.length >= 3)) ||
      typeof item.submitted_at !== "string" ||
      !(item.selected_offer_label === null || typeof item.selected_offer_label === "string") ||
      !(item.selected_offer_amount_cents === null || (typeof item.selected_offer_amount_cents === "number" && Number.isInteger(item.selected_offer_amount_cents))) ||
      !(item.selected_offer_currency === null || item.selected_offer_currency === "EUR") ||
      !(item.selected_offer_period_label === null || typeof item.selected_offer_period_label === "string")) {
      throw new MembershipApplicationAdminError("The organization application queue RPC returned an invalid application");
    }
    return {
      applicationId: item.application_id,
      applicantAccountId: item.applicant_account_id,
      applicantEmail: item.applicant_email,
      submittedAt: item.submitted_at,
      selectedOfferLabel: item.selected_offer_label,
      selectedOfferAmountCents: item.selected_offer_amount_cents,
      selectedOfferCurrency: item.selected_offer_currency,
      selectedOfferPeriodLabel: item.selected_offer_period_label,
    };
  });
}
export async function recordPriorCollegialApplicationDecision(
  client: MembershipApplicationAdminRpcClient,
  input: {
    applicationId: string;
    outcome: "approved" | "refused";
    decidedOn: string;
    competentBody: string;
    sourceReference?: string | null;
    membershipEffectiveOn?: string | null;
  },
): Promise<string> {
  if (!UUID.test(input.applicationId)) throw new MembershipApplicationAdminError("applicationId must be a valid UUID");
  if (input.outcome !== "approved" && input.outcome !== "refused") {
    throw new MembershipApplicationAdminError("outcome must be approved or refused");
  }
  date(input.decidedOn, "decidedOn");
  const competentBody = input.competentBody.trim();
  const sourceReference = input.sourceReference?.trim() || null;
  if (competentBody.length < 2 || competentBody.length > 160) {
    throw new MembershipApplicationAdminError("competentBody must contain 2 to 160 characters");
  }
  if (sourceReference !== null && sourceReference.length > 500) {
    throw new MembershipApplicationAdminError("sourceReference must not exceed 500 characters");
  }
  let effectiveOn: string | null = null;
  if (input.outcome === "approved") {
    if (!input.membershipEffectiveOn) {
      throw new MembershipApplicationAdminError("An approved application requires a membership effective date");
    }
    date(input.membershipEffectiveOn, "membershipEffectiveOn");
    if (input.membershipEffectiveOn < input.decidedOn) {
      throw new MembershipApplicationAdminError("Membership effective date cannot precede the decision");
    }
    effectiveOn = input.membershipEffectiveOn;
  } else if (input.membershipEffectiveOn) {
    throw new MembershipApplicationAdminError("A refused application cannot have a membership effective date");
  }
  const result = await call(client, "record_organization_application_decision_and_admission", {
    p_application_id: input.applicationId,
    p_decision_outcome: input.outcome,
    p_decided_on: input.decidedOn,
    p_competent_body: competentBody,
    p_source_reference: sourceReference,
    p_membership_effective_on: effectiveOn,
  });
  if (typeof result !== "string" || !UUID.test(result)) {
    throw new MembershipApplicationAdminError("The decision RPC did not return a valid decision UUID");
  }
  return result;
}
