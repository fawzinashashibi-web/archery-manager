/** Organization-scoped Secretary and Treasurer adjunct lifecycle management. */
export interface AdjunctRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}
export class AdjunctManagementError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "AdjunctManagementError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function call(client: AdjunctRpcClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new AdjunctManagementError(result.error.message, result.error.code);
  return result.data;
}
export interface AdjunctEligibleMember { accountId: string; email: string | null; }
export interface AdjunctAssignment {
  assignmentId: string;
  officeCode: "secretary" | "treasurer";
  titularAccountId: string;
  titularEmail: string | null;
  assignedOn: string;
  canAppoint: boolean;
  canManageActivation: boolean;
  delegation: null | {
    delegationId: string;
    adjunctAccountId: string;
    adjunctEmail: string | null;
    assignedOn: string;
    taskLabel: string;
    taskDescription: string | null;
    activationId: string | null;
    activationStartsAt: string | null;
    canEnd: boolean;
  };
}
export interface AdjunctActivationEvent { eventType: "activated" | "deactivated"; effectiveAt: string; reason: string; }
export interface AdjunctHistoryEntry {
  delegationId: string;
  officeCode: "secretary" | "treasurer";
  adjunctEmail: string | null;
  assignedOn: string;
  status: "active" | "ended";
  endedOn: string | null;
  endReason: string | null;
  taskLabel: string;
  activationEvents: AdjunctActivationEvent[];
}
export interface AdjunctManagementData {
  organizationId: string;
  displayName: string;
  assignments: AdjunctAssignment[];
  eligibleMembers: AdjunctEligibleMember[];
  history: AdjunctHistoryEntry[];
}
export async function getOrganizationAdjunctManagement(
  client: AdjunctRpcClient, organizationId: string,
): Promise<AdjunctManagementData> {
  if (!UUID.test(organizationId)) throw new AdjunctManagementError("organizationId must be a valid UUID");
  const result = await call(client, "get_organization_adjunct_management", { p_organization_id: organizationId });
  if (!isRecord(result) || result.organization_id !== organizationId ||
      typeof result.display_name !== "string" || !Array.isArray(result.assignments) ||
      !Array.isArray(result.eligible_members) || !Array.isArray(result.history)) {
    throw new AdjunctManagementError("The adjunct management RPC returned invalid data");
  }
  const assignments = result.assignments.map((item): AdjunctAssignment => {
    if (!isRecord(item) || typeof item.assignment_id !== "string" || !UUID.test(item.assignment_id) ||
        !["secretary", "treasurer"].includes(String(item.office_code)) ||
        typeof item.titular_account_id !== "string" || !UUID.test(item.titular_account_id) ||
        !(item.titular_email === null || typeof item.titular_email === "string") ||
        typeof item.assigned_on !== "string" || typeof item.can_appoint !== "boolean" ||
        typeof item.can_manage_activation !== "boolean") {
      throw new AdjunctManagementError("An adjunct titular assignment is invalid");
    }
    let delegation: AdjunctAssignment["delegation"] = null;
    if (item.delegation !== null) {
      const d = item.delegation;
      if (!isRecord(d) || typeof d.delegation_id !== "string" || !UUID.test(d.delegation_id) ||
          typeof d.adjunct_account_id !== "string" || !UUID.test(d.adjunct_account_id) ||
          !(d.adjunct_email === null || typeof d.adjunct_email === "string") ||
          typeof d.assigned_on !== "string" || typeof d.task_label !== "string" ||
          !(d.task_description === null || typeof d.task_description === "string") ||
          !(d.activation_id === null || (typeof d.activation_id === "string" && UUID.test(d.activation_id))) ||
          !(d.activation_starts_at === null || typeof d.activation_starts_at === "string") ||
          typeof d.can_end !== "boolean") {
        throw new AdjunctManagementError("An adjunct appointment is invalid");
      }
      delegation = {
        delegationId: d.delegation_id,
        adjunctAccountId: d.adjunct_account_id,
        adjunctEmail: d.adjunct_email,
        assignedOn: d.assigned_on,
        taskLabel: d.task_label,
        taskDescription: d.task_description,
        activationId: d.activation_id,
        activationStartsAt: d.activation_starts_at,
        canEnd: d.can_end,
      };
    }
    return {
      assignmentId: item.assignment_id,
      officeCode: item.office_code as AdjunctAssignment["officeCode"],
      titularAccountId: item.titular_account_id,
      titularEmail: item.titular_email,
      assignedOn: item.assigned_on,
      canAppoint: item.can_appoint,
      canManageActivation: item.can_manage_activation,
      delegation,
    };
  });
  const eligibleMembers = result.eligible_members.map((item): AdjunctEligibleMember => {
    if (!isRecord(item) || typeof item.account_id !== "string" || !UUID.test(item.account_id) ||
        !(item.email === null || typeof item.email === "string")) {
      throw new AdjunctManagementError("The eligible member list is invalid");
    }
    return { accountId: item.account_id, email: item.email };
  });
  const history = result.history.map((item): AdjunctHistoryEntry => {
    if (!isRecord(item) || typeof item.delegation_id !== "string" || !UUID.test(item.delegation_id) ||
        !["secretary", "treasurer"].includes(String(item.office_code)) ||
        !(item.adjunct_email === null || typeof item.adjunct_email === "string") ||
        typeof item.assigned_on !== "string" || !["active", "ended"].includes(String(item.status)) ||
        !(item.ended_on === null || typeof item.ended_on === "string") ||
        !(item.end_reason === null || typeof item.end_reason === "string") ||
        typeof item.task_label !== "string" || !Array.isArray(item.activation_events)) {
      throw new AdjunctManagementError("The adjunct appointment history is invalid");
    }
    const activationEvents = item.activation_events.map((event): AdjunctActivationEvent => {
      if (!isRecord(event) || !["activated", "deactivated"].includes(String(event.event_type)) ||
          typeof event.effective_at !== "string" || typeof event.reason !== "string") {
        throw new AdjunctManagementError("An adjunct activation history event is invalid");
      }
      return { eventType: event.event_type as AdjunctActivationEvent["eventType"], effectiveAt: event.effective_at, reason: event.reason };
    });
    return {
      delegationId: item.delegation_id,
      officeCode: item.office_code as AdjunctHistoryEntry["officeCode"],
      adjunctEmail: item.adjunct_email,
      assignedOn: item.assigned_on,
      status: item.status as AdjunctHistoryEntry["status"],
      endedOn: item.ended_on,
      endReason: item.end_reason,
      taskLabel: item.task_label,
      activationEvents,
    };
  });
  return { organizationId, displayName: result.display_name, assignments, eligibleMembers, history };
}
export async function appointOrganizationAdjunct(
  client: AdjunctRpcClient,
  input: { organizationId: string; titularAssignmentId: string; adjunctAccountId: string; taskLabel: string; taskDescription?: string },
): Promise<string> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.titularAssignmentId) || !UUID.test(input.adjunctAccountId)) {
    throw new AdjunctManagementError("Organization, titular and adjunct identifiers must be valid UUIDs");
  }
  const taskLabel = input.taskLabel.trim();
  const taskDescription = input.taskDescription?.trim() ?? "";
  if (taskLabel.length < 2 || taskLabel.length > 120 || taskDescription.length > 1000) {
    throw new AdjunctManagementError("The mission label must contain 2 to 120 characters and its description at most 1000 characters");
  }
  const result = await call(client, "appoint_organization_adjunct", {
    p_organization_id: input.organizationId,
    p_titular_assignment_id: input.titularAssignmentId,
    p_adjunct_account_id: input.adjunctAccountId,
    p_task_label: taskLabel,
    p_task_description: taskDescription || null,
  });
  if (typeof result !== "string" || !UUID.test(result)) {
    throw new AdjunctManagementError("The appointment RPC did not return a valid identifier");
  }
  return result;
}
export async function setOrganizationAdjunctActivation(
  client: AdjunctRpcClient,
  input: { organizationId: string; delegationId: string; activate: boolean; reason: string },
): Promise<void> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.delegationId)) {
    throw new AdjunctManagementError("Organization and delegation identifiers must be valid UUIDs");
  }
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500) throw new AdjunctManagementError("A reason of 3 to 500 characters is required");
  await call(client, "set_organization_adjunct_activation", {
    p_organization_id: input.organizationId, p_delegation_id: input.delegationId,
    p_activate: input.activate, p_reason: reason,
  });
}
export async function endOrganizationAdjunctAppointment(
  client: AdjunctRpcClient,
  input: { organizationId: string; delegationId: string; reason: string },
): Promise<void> {
  if (!UUID.test(input.organizationId) || !UUID.test(input.delegationId)) {
    throw new AdjunctManagementError("Organization and delegation identifiers must be valid UUIDs");
  }
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500) throw new AdjunctManagementError("A reason of 3 to 500 characters is required");
  await call(client, "end_organization_adjunct_appointment", {
    p_organization_id: input.organizationId, p_delegation_id: input.delegationId, p_reason: reason,
  });
}
