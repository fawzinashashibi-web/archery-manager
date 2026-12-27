/** President-controlled, organization-scoped IT access-administration authorization. */
export interface ItAccessAdministrationRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}
export class ItAccessAdministrationError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "ItAccessAdministrationError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function call(client: ItAccessAdministrationRpcClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new ItAccessAdministrationError(result.error.message, result.error.code);
  return result.data;
}
export interface ItAccessAdministrationStatus {
  authorized: boolean;
  authorizationId: string | null;
  itManagerAccountId: string | null;
  authorizedAt: string | null;
}
export async function getItAccessAdministrationStatus(
  client: ItAccessAdministrationRpcClient,
  organizationId: string,
): Promise<ItAccessAdministrationStatus> {
  if (!UUID.test(organizationId)) throw new ItAccessAdministrationError("organizationId must be a valid UUID");
  const result = await call(client, "get_organization_it_access_administration_status", {
    p_organization_id: organizationId,
  });
  if (!isRecord(result) || typeof result.authorized !== "boolean" ||
      !(result.authorization_id === null || (typeof result.authorization_id === "string" && UUID.test(result.authorization_id))) ||
      !(result.it_manager_account_id === null || (typeof result.it_manager_account_id === "string" && UUID.test(result.it_manager_account_id))) ||
      !(result.authorized_at === null || typeof result.authorized_at === "string")) {
    throw new ItAccessAdministrationError("The IT access-administration status RPC returned invalid data");
  }
  return {
    authorized: result.authorized,
    authorizationId: result.authorization_id,
    itManagerAccountId: result.it_manager_account_id,
    authorizedAt: result.authorized_at,
  };
}
export async function setItAccessAdministrationAuthorization(
  client: ItAccessAdministrationRpcClient,
  input: { organizationId: string; authorized: boolean; reason: string },
): Promise<void> {
  if (!UUID.test(input.organizationId)) throw new ItAccessAdministrationError("organizationId must be a valid UUID");
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500) {
    throw new ItAccessAdministrationError("The reason must contain 3 to 500 characters");
  }
  await call(client, "set_organization_it_access_administration_authorization", {
    p_organization_id: input.organizationId,
    p_authorized: input.authorized,
    p_reason: reason,
  });
}
