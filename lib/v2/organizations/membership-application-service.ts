/** Typed application boundary for personal organization membership applications. */
export interface MembershipApplicationRpcError { message: string; code?: string }
export interface MembershipApplicationRpcResult { data: unknown; error: MembershipApplicationRpcError | null }
export interface MembershipApplicationRpcClient {
  rpc(functionName: string, args?: Record<string, unknown>): PromiseLike<MembershipApplicationRpcResult>;
}
export class MembershipApplicationServiceError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "MembershipApplicationServiceError";
    this.code = code;
  }
}
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type MembershipApplicationStatus = "submitted" | "approved" | "refused" | "withdrawn" | "admitted";
export interface MembershipApplication {
  applicationId: string;
  organizationId: string;
  organizationName: string;
  status: MembershipApplicationStatus;
  submittedAt: string;
  decidedAt: string | null;
  withdrawnAt: string | null;
  selectedOfferLabel: string | null;
  selectedOfferAmountCents: number | null;
  selectedOfferCurrency: "EUR" | null;
  selectedOfferPeriodLabel: string | null;
}
function requireUuid(value: string, field: string): void {
  if (!UUID_PATTERN.test(value)) throw new MembershipApplicationServiceError(`${field} must be a valid UUID`);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function invoke(client: MembershipApplicationRpcClient, name: string, args?: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new MembershipApplicationServiceError(result.error.message, result.error.code);
  return result.data;
}
export async function submitMembershipApplication(
  client: MembershipApplicationRpcClient, organizationId: string, selectedOfferId?: string | null,
): Promise<string> {
  requireUuid(organizationId, "organizationId");
  if (selectedOfferId) requireUuid(selectedOfferId, "selectedOfferId");
  const result = await invoke(client, "submit_organization_membership_application", {
    p_organization_id: organizationId,
    p_selected_offer_id: selectedOfferId ?? null,
  });
  if (typeof result !== "string" || !UUID_PATTERN.test(result)) {
    throw new MembershipApplicationServiceError("The application submission RPC did not return a valid UUID");
  }
  return result;
}
export async function withdrawMembershipApplication(
  client: MembershipApplicationRpcClient, applicationId: string,
): Promise<void> {
  requireUuid(applicationId, "applicationId");
  await invoke(client, "withdraw_organization_membership_application", { p_application_id: applicationId });
}
export async function listMyMembershipApplications(
  client: MembershipApplicationRpcClient,
): Promise<MembershipApplication[]> {
  const result = await invoke(client, "get_my_organization_membership_applications");
  if (!Array.isArray(result)) throw new MembershipApplicationServiceError("The application history RPC returned an invalid list");
  const statuses: MembershipApplicationStatus[] = ["submitted", "approved", "refused", "withdrawn", "admitted"];
  return result.map((item) => {
    if (!isRecord(item) ||
      typeof item.application_id !== "string" || !UUID_PATTERN.test(item.application_id) ||
      typeof item.organization_id !== "string" || !UUID_PATTERN.test(item.organization_id) ||
      typeof item.organization_name !== "string" || item.organization_name.length < 1 ||
      typeof item.status !== "string" || !statuses.includes(item.status as MembershipApplicationStatus) ||
      typeof item.submitted_at !== "string" ||
      !(item.decided_at === null || typeof item.decided_at === "string") ||
      !(item.withdrawn_at === null || typeof item.withdrawn_at === "string") ||
      !(item.selected_offer_label === null || typeof item.selected_offer_label === "string") ||
      !(item.selected_offer_amount_cents === null || (typeof item.selected_offer_amount_cents === "number" && Number.isInteger(item.selected_offer_amount_cents))) ||
      !(item.selected_offer_currency === null || item.selected_offer_currency === "EUR") ||
      !(item.selected_offer_period_label === null || typeof item.selected_offer_period_label === "string")) {
      throw new MembershipApplicationServiceError("The application history RPC returned an invalid application");
    }
    return {
      applicationId: item.application_id,
      organizationId: item.organization_id,
      organizationName: item.organization_name,
      status: item.status as MembershipApplicationStatus,
      submittedAt: item.submitted_at,
      decidedAt: item.decided_at,
      withdrawnAt: item.withdrawn_at,
      selectedOfferLabel: item.selected_offer_label,
      selectedOfferAmountCents: item.selected_offer_amount_cents,
      selectedOfferCurrency: item.selected_offer_currency,
      selectedOfferPeriodLabel: item.selected_offer_period_label,
    };
  });
}
