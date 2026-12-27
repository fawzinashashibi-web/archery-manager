/** Typed application boundary for organization draft creation and scoped listing. */
export interface OrganizationRpcError {
  message: string;
  code?: string;
}

export interface OrganizationRpcResult {
  data: unknown;
  error: OrganizationRpcError | null;
}

export interface OrganizationRpcClient {
  rpc(
    functionName: string,
    args?: Record<string, unknown>,
  ): PromiseLike<OrganizationRpcResult>;
}

export class OrganizationServiceError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "OrganizationServiceError";
    this.code = code;
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CreateOrganizationInput {
  displayName: string;
  legalName?: string | null;
}

export interface ManagedOrganization {
  organizationId: string;
  displayName: string;
  legalName: string | null;
  verificationStatus: "draft" | "pending_verification" | "verified" | "rejected";
  responsibilities: Array<
    "president" | "secretary" | "treasurer" | "it_manager" | "vice_president"
  >;
  isProvisional: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function createOrganization(
  client: OrganizationRpcClient,
  input: CreateOrganizationInput,
): Promise<string> {
  const displayName = input.displayName.trim();
  const legalName = input.legalName?.trim() || null;

  if (displayName.length < 2 || displayName.length > 160) {
    throw new OrganizationServiceError("Organization name must contain 2 to 160 characters");
  }
  if (legalName !== null && (legalName.length < 2 || legalName.length > 200)) {
    throw new OrganizationServiceError("Legal name must contain 2 to 200 characters");
  }

  const result = await client.rpc("create_organization", {
    p_display_name: displayName,
    p_legal_name: legalName,
  });

  if (result.error) {
    throw new OrganizationServiceError(result.error.message, result.error.code);
  }
  if (typeof result.data !== "string" || !UUID_PATTERN.test(result.data)) {
    throw new OrganizationServiceError("The create_organization RPC did not return a valid UUID");
  }

  return result.data;
}

export interface UpdateOrganizationDraftInput {
  organizationId: string;
  displayName: string;
  legalName?: string | null;
}

export async function updateOrganizationDraft(
  client: OrganizationRpcClient,
  input: UpdateOrganizationDraftInput,
): Promise<void> {
  const displayName = input.displayName.trim();
  const legalName = input.legalName?.trim() || null;

  if (!UUID_PATTERN.test(input.organizationId)) {
    throw new OrganizationServiceError("organizationId must be a valid UUID");
  }
  if (displayName.length < 2 || displayName.length > 160) {
    throw new OrganizationServiceError("Organization name must contain 2 to 160 characters");
  }
  if (legalName !== null && (legalName.length < 2 || legalName.length > 200)) {
    throw new OrganizationServiceError("Legal name must contain 2 to 200 characters");
  }

  const result = await client.rpc("update_my_organization_draft", {
    p_organization_id: input.organizationId,
    p_display_name: displayName,
    p_legal_name: legalName,
  });

  if (result.error) {
    throw new OrganizationServiceError(result.error.message, result.error.code);
  }
}

export async function listMyOrganizations(
  client: OrganizationRpcClient,
): Promise<ManagedOrganization[]> {
  const result = await client.rpc("get_my_organizations");

  if (result.error) {
    throw new OrganizationServiceError(result.error.message, result.error.code);
  }
  if (!Array.isArray(result.data)) {
    throw new OrganizationServiceError("The get_my_organizations RPC returned an invalid list");
  }

  const validStatuses = ["draft", "pending_verification", "verified", "rejected"];
  const validResponsibilities = [
    "president",
    "secretary",
    "treasurer",
    "it_manager",
    "vice_president",
  ];

  return result.data.map((item) => {
    if (
      !isRecord(item) ||
      typeof item.organization_id !== "string" ||
      !UUID_PATTERN.test(item.organization_id) ||
      typeof item.display_name !== "string" ||
      !(item.legal_name === null || typeof item.legal_name === "string") ||
      typeof item.verification_status !== "string" ||
      !validStatuses.includes(item.verification_status) ||
      !Array.isArray(item.responsibilities) ||
      !item.responsibilities.every(
        (role) => typeof role === "string" && validResponsibilities.includes(role),
      ) ||
      typeof item.is_provisional !== "boolean"
    ) {
      throw new OrganizationServiceError("The get_my_organizations RPC returned an invalid organization");
    }

    return {
      organizationId: item.organization_id,
      displayName: item.display_name,
      legalName: item.legal_name,
      verificationStatus:
        item.verification_status as ManagedOrganization["verificationStatus"],
      responsibilities:
        item.responsibilities as ManagedOrganization["responsibilities"],
      isProvisional: item.is_provisional,
    };
  });
}
