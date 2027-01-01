import { getParisDateInputValue } from "./date-utils";
/** President/delegated Vice-President termination and Secretary/activated Secretary Adjunct read-only member administration. */
export interface OrganizationMemberAdminRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}
export class OrganizationMemberAdminError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "OrganizationMemberAdminError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function call(client: OrganizationMemberAdminRpcClient, name: string, args?: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new OrganizationMemberAdminError(result.error.message, result.error.code);
  return result.data;
}
export interface OrganizationMemberAdminItem {
  membershipId: string;
  accountId: string;
  email: string | null;
  joinedOn: string;
  isCurrentAccount: boolean;
}
export async function listOrganizationMembersForPresident(client: OrganizationMemberAdminRpcClient, organizationId: string): Promise<OrganizationMemberAdminItem[]> {
  if (!UUID.test(organizationId)) throw new OrganizationMemberAdminError("organizationId must be a valid UUID");
  const result = await call(client, "get_organization_membership_admin_list", { p_organization_id: organizationId });
  if (!Array.isArray(result)) throw new OrganizationMemberAdminError("The organization member list RPC returned invalid data");
  return result.map((item): OrganizationMemberAdminItem => {
    if (!isRecord(item) || typeof item.membership_id !== "string" || !UUID.test(item.membership_id) ||
      typeof item.account_id !== "string" || !UUID.test(item.account_id) ||
      !(item.member_email === null || typeof item.member_email === "string") ||
      typeof item.joined_on !== "string" || typeof item.is_current_account !== "boolean") {
      throw new OrganizationMemberAdminError("The organization member list contains invalid data");
    }
    return { membershipId: item.membership_id, accountId: item.account_id, email: item.member_email,
      joinedOn: item.joined_on, isCurrentAccount: item.is_current_account };
  });
}
export async function endOrganizationMembershipByPresident(client: OrganizationMemberAdminRpcClient, input: { organizationId: string; membershipId: string; reason: string; sourceReference?: string | null }): Promise<void> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.membershipId)) throw new OrganizationMemberAdminError("Organization and membership identifiers must be valid UUIDs");
  const reason = input.reason.trim(), sourceReference = input.sourceReference?.trim() || null;
  if (reason.length < 3 || reason.length > 500) throw new OrganizationMemberAdminError("The reason must contain 3 to 500 characters");
  if (sourceReference !== null && sourceReference.length > 500) throw new OrganizationMemberAdminError("The source reference must not exceed 500 characters");
  await call(client, "end_organization_membership_by_president", { p_organization_id: input.organizationId, p_membership_id: input.membershipId, p_reason: reason, p_source_reference: sourceReference });
}
export async function resignFromOrganization(client: OrganizationMemberAdminRpcClient, organizationId: string, effectiveOn: string, now: Date = new Date()): Promise<void> {
  if (!UUID.test(organizationId) || !/^\d{4}-\d{2}-\d{2}$/.test(effectiveOn)) throw new OrganizationMemberAdminError("A valid Organization and resignation date are required");
  const [year, month, day] = effectiveOn.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day ||
      effectiveOn > getParisDateInputValue(now)) throw new OrganizationMemberAdminError("The resignation date must be a valid date no later than today");
  await call(client, "resign_from_organization", { p_organization_id: organizationId, p_effective_on: effectiveOn });
}
export async function canEndOrganizationMembership(client: OrganizationMemberAdminRpcClient, organizationId: string): Promise<boolean> {
  if (!UUID.test(organizationId)) throw new OrganizationMemberAdminError("organizationId must be a valid UUID");
  const result = await call(client, "can_end_organization_membership", { p_organization_id: organizationId });
  if (typeof result !== "boolean") throw new OrganizationMemberAdminError("The membership administration capability RPC returned invalid data");
  return result;
}
