/** Read-only, organization-scoped membership timeline. */
export interface OrganizationMembershipHistoryRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}
export class OrganizationMembershipHistoryError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "OrganizationMembershipHistoryError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
export type OrganizationMembershipEventType =
  | "membership_recorded" | "membership_renewed" | "resignation_recorded"
  | "membership_ended" | "membership_corrected";
export interface OrganizationMembershipHistoryItem {
  eventId: number;
  membershipId: string;
  accountId: string;
  memberEmail: string | null;
  eventType: OrganizationMembershipEventType;
  effectiveOn: string;
  actorAccountId: string | null;
  actorEmail: string | null;
  sourceKind: "collegial_decision" | "member_declaration" | "administrative_record" | "system";
  reason: string | null;
  recordedAt: string;
}
export async function listOrganizationMembershipHistory(
  client: OrganizationMembershipHistoryRpcClient, organizationId: string, limit = 100,
): Promise<OrganizationMembershipHistoryItem[]> {
  if (!UUID.test(organizationId)) throw new OrganizationMembershipHistoryError("organizationId must be a valid UUID");
  if (!Number.isInteger(limit) || limit < 1 || limit > 200) throw new OrganizationMembershipHistoryError("History limit must be between 1 and 200");
  const result = await client.rpc("get_organization_membership_events", {
    p_organization_id: organizationId, p_limit: limit,
  });
  if (result.error) throw new OrganizationMembershipHistoryError(result.error.message, result.error.code);
  if (!Array.isArray(result.data)) throw new OrganizationMembershipHistoryError("The organization membership history is invalid");
  const eventTypes: OrganizationMembershipEventType[] = ["membership_recorded","membership_renewed","resignation_recorded","membership_ended","membership_corrected"];
  const sourceKinds = ["collegial_decision","member_declaration","administrative_record","system"] as const;
  return result.data.map((item): OrganizationMembershipHistoryItem => {
    if (!isRecord(item) ||
      !(typeof item.event_id === "number" || (typeof item.event_id === "string" && /^\d+$/.test(item.event_id))) ||
      typeof item.membership_id !== "string" || !UUID.test(item.membership_id) ||
      typeof item.account_id !== "string" || !UUID.test(item.account_id) ||
      !(item.member_email === null || typeof item.member_email === "string") ||
      typeof item.event_type !== "string" || !eventTypes.includes(item.event_type as OrganizationMembershipEventType) ||
      typeof item.effective_on !== "string" ||
      !(item.actor_account_id === null || (typeof item.actor_account_id === "string" && UUID.test(item.actor_account_id))) ||
      !(item.actor_email === null || typeof item.actor_email === "string") ||
      typeof item.source_kind !== "string" || !sourceKinds.includes(item.source_kind as typeof sourceKinds[number]) ||
      !(item.reason === null || typeof item.reason === "string") ||
      typeof item.recorded_at !== "string") {
      throw new OrganizationMembershipHistoryError("The organization membership history contains invalid data");
    }
    const eventId = Number(item.event_id);
    if (!Number.isSafeInteger(eventId) || eventId < 1) throw new OrganizationMembershipHistoryError("The membership event identifier is invalid");
    return {
      eventId, membershipId: item.membership_id, accountId: item.account_id,
      memberEmail: item.member_email, eventType: item.event_type as OrganizationMembershipEventType,
      effectiveOn: item.effective_on, actorAccountId: item.actor_account_id,
      actorEmail: item.actor_email, sourceKind: item.source_kind as OrganizationMembershipHistoryItem["sourceKind"],
      reason: item.reason, recordedAt: item.recorded_at,
    };
  });
}
