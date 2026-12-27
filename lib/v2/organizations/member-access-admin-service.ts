/** Organization-scoped access administration, separate from membership and personal-account lifecycle. */
export interface OrganizationMemberAccessRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}
export class OrganizationMemberAccessError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "OrganizationMemberAccessError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function call(client: OrganizationMemberAccessRpcClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new OrganizationMemberAccessError(result.error.message, result.error.code);
  return result.data;
}
export type OrganizationMemberAccessStatus = "active" | "suspended" | null;
export interface OrganizationMemberAccessItem {
  membershipId: string;
  accountId: string;
  email: string | null;
  joinedOn: string;
  accessGrantId: string | null;
  accessStatus: OrganizationMemberAccessStatus;
}
export type OrganizationMemberAccessAction = "grant" | "suspend" | "reactivate" | "revoke";
export async function listOrganizationMemberAccess(
  client: OrganizationMemberAccessRpcClient, organizationId: string,
): Promise<OrganizationMemberAccessItem[]> {
  if (!UUID.test(organizationId)) throw new OrganizationMemberAccessError("organizationId must be a valid UUID");
  const result = await call(client, "get_organization_member_access_admin_list", { p_organization_id: organizationId });
  if (!Array.isArray(result)) throw new OrganizationMemberAccessError("The organization member access list is invalid");
  return result.map((item): OrganizationMemberAccessItem => {
    if (!isRecord(item) ||
      typeof item.membership_id !== "string" || !UUID.test(item.membership_id) ||
      typeof item.account_id !== "string" || !UUID.test(item.account_id) ||
      !(item.member_email === null || typeof item.member_email === "string") ||
      typeof item.joined_on !== "string" ||
      !(item.access_grant_id === null || (typeof item.access_grant_id === "string" && UUID.test(item.access_grant_id))) ||
      !(item.access_status === null || item.access_status === "active" || item.access_status === "suspended")) {
      throw new OrganizationMemberAccessError("The organization member access list contains invalid data");
    }
    return {
      membershipId: item.membership_id,
      accountId: item.account_id,
      email: item.member_email,
      joinedOn: item.joined_on,
      accessGrantId: item.access_grant_id,
      accessStatus: item.access_status,
    };
  });
}
export async function manageOrganizationMemberAccess(
  client: OrganizationMemberAccessRpcClient,
  input: { organizationId: string; membershipId: string; action: OrganizationMemberAccessAction; reason: string },
): Promise<string> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.membershipId)) {
    throw new OrganizationMemberAccessError("Organization and membership identifiers must be valid UUIDs");
  }
  if (!["grant", "suspend", "reactivate", "revoke"].includes(input.action)) {
    throw new OrganizationMemberAccessError("Unsupported access action");
  }
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500) {
    throw new OrganizationMemberAccessError("The reason must contain 3 to 500 characters");
  }
  const result = await call(client, "manage_organization_member_access", {
    p_organization_id: input.organizationId,
    p_membership_id: input.membershipId,
    p_action: input.action,
    p_reason: reason,
  });
  if (typeof result !== "string" || !UUID.test(result)) {
    throw new OrganizationMemberAccessError("The access administration RPC returned an invalid grant identifier");
  }
  return result;
}
