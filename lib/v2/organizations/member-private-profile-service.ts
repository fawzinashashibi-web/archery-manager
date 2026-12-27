export interface OrganizationMemberPrivateProfileRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}

export class OrganizationMemberPrivateProfileError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "OrganizationMemberPrivateProfileError";
    this.code = code;
  }
}

export interface OrganizationMemberPrivateProfile {
  accountId: string;
  email: string | null;
  dateOfBirth: string | null;
  profilePhotoPath: string | null;
  federationLicenses: Array<{
    federationName: string;
    licenseNumber: string;
    season: string | null;
    status: "active" | "inactive" | "expired";
  }>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function getOrganizationMemberPrivateProfile(
  client: OrganizationMemberPrivateProfileRpcClient,
  organizationId: string,
  accountId: string,
): Promise<OrganizationMemberPrivateProfile> {
  if (!UUID.test(organizationId) || !UUID.test(accountId)) {
    throw new OrganizationMemberPrivateProfileError("Organization and account identifiers must be valid UUIDs");
  }
  const { data, error } = await client.rpc("get_organization_member_private_profile", {
    p_organization_id: organizationId,
    p_member_account_id: accountId,
  });
  if (error) throw new OrganizationMemberPrivateProfileError(error.message, error.code);
  if (!isRecord(data) || data.account_id !== accountId ||
    !(data.email === null || typeof data.email === "string") ||
    !(data.date_of_birth === null || typeof data.date_of_birth === "string") ||
    !(data.profile_photo_path === null || typeof data.profile_photo_path === "string") ||
    !Array.isArray(data.federation_licenses)) {
    throw new OrganizationMemberPrivateProfileError("The private member profile RPC returned invalid data");
  }

  const federationLicenses = data.federation_licenses.map((license): OrganizationMemberPrivateProfile["federationLicenses"][number] => {
    if (!isRecord(license) || typeof license.federation_name !== "string" ||
      typeof license.license_number !== "string" ||
      !(license.season === null || typeof license.season === "string") ||
      !["active", "inactive", "expired"].includes(String(license.status))) {
      throw new OrganizationMemberPrivateProfileError("The federation license list contains invalid data");
    }
    return {
      federationName: license.federation_name,
      licenseNumber: license.license_number,
      season: license.season,
      status: license.status as "active" | "inactive" | "expired",
    };
  });

  return {
    accountId,
    email: data.email,
    dateOfBirth: data.date_of_birth,
    profilePhotoPath: data.profile_photo_path,
    federationLicenses,
  };
}
