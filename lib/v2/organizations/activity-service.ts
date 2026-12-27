export function toOrganizationDateTimeLocalInput(value: string): string {
  const normalized = value.trim().replace(" ", "T");
  const match = /^(\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2})/.exec(normalized);
  return match?.[1] ?? "";
}
\nexport type OrganizationActivityType = "organization_training" | "competition" | "event";
export type OrganizationActivityStatus = "scheduled" | "cancelled";
export interface OrganizationActivity {
  activityId: string;
  activityType: OrganizationActivityType;
  title: string;
  description: string;
  location: string | null;
  startsAt: string;
  endsAt: string;
  timeZone: string;
  status: OrganizationActivityStatus;
}
export interface OrganizationActivityRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}
export class OrganizationActivityServiceError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "OrganizationActivityServiceError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function localDateTimeIsValid(value: string): boolean {
  if (!LOCAL_DATETIME.test(value)) return false;
  const [date, time] = value.split("T");
  const [year, month, day] = date.split("-").map(Number);
  const [hour, minute] = time.split(":").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day, hour, minute));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day && parsed.getUTCHours() === hour && parsed.getUTCMinutes() === minute;
}
function parseActivity(value: unknown): OrganizationActivity {
  if (!isRecord(value) || typeof value.activity_id !== "string" || !UUID.test(value.activity_id) ||
    !["organization_training", "competition", "event"].includes(String(value.activity_type)) ||
    typeof value.title !== "string" || typeof value.description !== "string" ||
    !(value.location === null || typeof value.location === "string") ||
    typeof value.starts_at !== "string" || typeof value.ends_at !== "string" ||
    typeof value.time_zone !== "string" || !["scheduled", "cancelled"].includes(String(value.status))) {
    throw new OrganizationActivityServiceError("The Organization activity RPC returned an invalid activity");
  }
  return {
    activityId: value.activity_id,
    activityType: value.activity_type as OrganizationActivityType,
    title: value.title,
    description: value.description,
    location: value.location,
    startsAt: value.starts_at,
    endsAt: value.ends_at,
    timeZone: value.time_zone,
    status: value.status as OrganizationActivityStatus,
  };
}
export async function listOrganizationActivities(
  client: OrganizationActivityRpcClient,
  organizationId: string,
): Promise<OrganizationActivity[]> {
  if (!UUID.test(organizationId)) throw new OrganizationActivityServiceError("organizationId must be a valid UUID");
  const result = await client.rpc("get_organization_activities", { p_organization_id: organizationId });
  if (result.error) throw new OrganizationActivityServiceError(result.error.message, result.error.code);
  if (!Array.isArray(result.data)) throw new OrganizationActivityServiceError("The Organization activity RPC returned an invalid list");
  return result.data.map(parseActivity);
}
export async function createOrganizationActivity(
  client: OrganizationActivityRpcClient,
  input: {
    organizationId: string;
    activityType: OrganizationActivityType;
    title: string;
    description?: string;
    location?: string | null;
    startsAt: string;
    endsAt: string;
  },
): Promise<string> {
  const title = input.title.trim();
  const description = input.description?.trim() ?? "";
  const location = input.location?.trim() || null;
  if (!UUID.test(input.organizationId) || !["organization_training", "competition", "event"].includes(input.activityType) ||
    title.length < 2 || title.length > 160 || description.length > 4000 ||
    (location !== null && location.length > 240) ||
    !localDateTimeIsValid(input.startsAt) || !localDateTimeIsValid(input.endsAt) ||
    input.endsAt <= input.startsAt) {
    throw new OrganizationActivityServiceError("Invalid Organization activity details");
  }
  const result = await client.rpc("create_organization_activity", {
    p_organization_id: input.organizationId,
    p_activity_type: input.activityType,
    p_title: title,
    p_description: description,
    p_location: location,
    p_starts_at: input.startsAt,
    p_ends_at: input.endsAt,
  });
  if (result.error) throw new OrganizationActivityServiceError(result.error.message, result.error.code);
  if (typeof result.data !== "string" || !UUID.test(result.data)) {
    throw new OrganizationActivityServiceError("The create activity RPC did not return a valid UUID");
  }
  return result.data;
}
export async function cancelOrganizationActivity(
  client: OrganizationActivityRpcClient,
  input: { organizationId: string; activityId: string; reason: string },
): Promise<void> {
  const reason = input.reason.trim();
  if (!UUID.test(input.organizationId) || !UUID.test(input.activityId) || reason.length < 3 || reason.length > 500) {
    throw new OrganizationActivityServiceError("Invalid Organization activity cancellation details");
  }
  const result = await client.rpc("cancel_organization_activity", {
    p_organization_id: input.organizationId,
    p_activity_id: input.activityId,
    p_reason: reason,
  });
  if (result.error) throw new OrganizationActivityServiceError(result.error.message, result.error.code);
}

export async function updateOrganizationActivity(
  client: OrganizationActivityRpcClient,
  input: {
    organizationId: string; activityId: string; activityType: OrganizationActivityType;
    title: string; description?: string; location?: string | null; startsAt: string; endsAt: string;
  },
): Promise<void> {
  const title=input.title.trim(), description=input.description?.trim()??"", location=input.location?.trim()||null;
  if (!UUID.test(input.organizationId)||!UUID.test(input.activityId)||
    !["organization_training","competition","event"].includes(input.activityType)||
    title.length<2||title.length>160||description.length>4000||
    (location!==null&&location.length>240)||!localDateTimeIsValid(input.startsAt)||
    !localDateTimeIsValid(input.endsAt)||input.endsAt<=input.startsAt) {
    throw new OrganizationActivityServiceError("Invalid Organization activity update details");
  }
  const result=await client.rpc("update_organization_activity",{
    p_organization_id:input.organizationId,p_activity_id:input.activityId,p_activity_type:input.activityType,
    p_title:title,p_description:description,p_location:location,p_starts_at:input.startsAt,p_ends_at:input.endsAt,
  });
  if(result.error)throw new OrganizationActivityServiceError(result.error.message,result.error.code);
}
