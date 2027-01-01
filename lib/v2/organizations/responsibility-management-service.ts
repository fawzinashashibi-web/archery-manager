/** President or actively delegated Vice-President management of organization application responsibilities. */
export type OrganizationResponsibilityCode = "secretary" | "treasurer" | "it_manager" | "vice_president";
export interface ResponsibilityRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}
export class ResponsibilityManagementError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "ResponsibilityManagementError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function call(client: ResponsibilityRpcClient, name: string, args?: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new ResponsibilityManagementError(result.error.message, result.error.code);
  return result.data;
}
export interface ResponsibilityAssignment {
  assignmentId: string;
  accountId: string;
  email: string | null;
  responsibilityCode: OrganizationResponsibilityCode | "president";
  assignedOn: string;
  status: "active" | "ended";
  endedOn: string | null;
  endReason: string | null;
}
export interface EligibleOrganizationMember {
  accountId: string;
  email: string | null;
}
export interface ResponsibilityManagementData {
  organizationId: string;
  displayName: string;
  verificationStatus: "draft" | "pending_verification" | "verified" | "rejected";
  assignments: ResponsibilityAssignment[];
  eligibleMembers: EligibleOrganizationMember[];
  canManage: boolean;
  canRevoke: boolean;
}
const RESPONSIBILITIES = ["secretary", "treasurer", "it_manager", "vice_president"] as const;
export async function getOrganizationResponsibilityManagement(
  client: ResponsibilityRpcClient, organizationId: string,
): Promise<ResponsibilityManagementData> {
  if (!UUID.test(organizationId)) throw new ResponsibilityManagementError("organizationId must be a valid UUID");
  const result = await call(client, "get_organization_responsibility_management", { p_organization_id: organizationId });
  const canManage = await call(client, "can_manage_organization_responsibilities", { p_organization_id: organizationId });
  const canRevoke = await call(client, "can_revoke_organization_responsibilities", { p_organization_id: organizationId });
  if (typeof canManage !== "boolean" || typeof canRevoke !== "boolean") {
    throw new ResponsibilityManagementError("The responsibility management capability RPC returned invalid data");
  }
  if (!record(result) ||
      result.organization_id !== organizationId ||
      typeof result.display_name !== "string" ||
      !["draft", "pending_verification", "verified", "rejected"].includes(String(result.verification_status)) ||
      !Array.isArray(result.assignments) || !Array.isArray(result.eligible_members)) {
    throw new ResponsibilityManagementError("The responsibility management RPC returned invalid data");
  }
  const assignments = result.assignments.map((item): ResponsibilityAssignment => {
    if (!record(item) || typeof item.assignment_id !== "string" || !UUID.test(item.assignment_id) ||
        typeof item.account_id !== "string" || !UUID.test(item.account_id) ||
        !(item.email === null || typeof item.email === "string") ||
        !["president", ...RESPONSIBILITIES].includes(String(item.office_code)) ||
        typeof item.assigned_on !== "string" ||
        !["active", "ended"].includes(String(item.status)) ||
        !(item.ended_on === null || typeof item.ended_on === "string") ||
        !(item.end_reason === null || typeof item.end_reason === "string") ||
        (item.status === "active" && (item.ended_on !== null || item.end_reason !== null)) ||
        (item.status === "ended" && (typeof item.ended_on !== "string" || typeof item.end_reason !== "string"))) {
      throw new ResponsibilityManagementError("The responsibility assignment history is invalid");
    }
    return {
      assignmentId: item.assignment_id,
      accountId: item.account_id,
      email: item.email,
      responsibilityCode: item.office_code as ResponsibilityAssignment["responsibilityCode"],
      assignedOn: item.assigned_on,
      status: item.status as ResponsibilityAssignment["status"],
      endedOn: item.ended_on,
      endReason: item.end_reason,
    };
  });
  const eligibleMembers = result.eligible_members.map((item): EligibleOrganizationMember => {
    if (!record(item) || typeof item.account_id !== "string" || !UUID.test(item.account_id) ||
        !(item.email === null || typeof item.email === "string")) {
      throw new ResponsibilityManagementError("The eligible member list is invalid");
    }
    return { accountId: item.account_id, email: item.email };
  });
  return {
    organizationId,
    displayName: result.display_name,
    verificationStatus: result.verification_status as ResponsibilityManagementData["verificationStatus"],
    assignments,
    eligibleMembers,
    canManage,
    canRevoke,
  };
}
export async function assignOrganizationResponsibility(
  client: ResponsibilityRpcClient,
  input: { organizationId: string; accountId: string; responsibilityCode: OrganizationResponsibilityCode },
): Promise<string> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.accountId)) {
    throw new ResponsibilityManagementError("Organization and member identifiers must be valid UUIDs");
  }
  if (!RESPONSIBILITIES.includes(input.responsibilityCode)) {
    throw new ResponsibilityManagementError("Unsupported application responsibility");
  }
  const result = await call(client, "assign_organization_application_responsibility", {
    p_organization_id: input.organizationId,
    p_account_id: input.accountId,
    p_responsibility_code: input.responsibilityCode,
  });
  if (typeof result !== "string" || !UUID.test(result)) {
    throw new ResponsibilityManagementError("The nomination RPC did not return a valid assignment identifier");
  }
  return result;
}
export async function endOrganizationResponsibility(
  client: ResponsibilityRpcClient,
  input: { organizationId: string; assignmentId: string; reason: string },
): Promise<void> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.assignmentId)) {
    throw new ResponsibilityManagementError("Organization and assignment identifiers must be valid UUIDs");
  }
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500) {
    throw new ResponsibilityManagementError("The revocation reason must contain 3 to 500 characters");
  }
  await call(client, "end_organization_application_responsibility", {
    p_organization_id: input.organizationId,
    p_assignment_id: input.assignmentId,
    p_reason: reason,
  });
}
