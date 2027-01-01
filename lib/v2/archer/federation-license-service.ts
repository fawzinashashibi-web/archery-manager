export interface ArcherFederationLicenseRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}

export interface ArcherFederationLicense {
  licenseId: string;
  federationName: string;
  licenseNumber: string;
  season: string | null;
  status: "active" | "inactive" | "expired";
}

export class ArcherFederationLicenseError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "ArcherFederationLicenseError";
    this.code = code;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function listMyArcherFederationLicenses(
  client: ArcherFederationLicenseRpcClient,
): Promise<ArcherFederationLicense[]> {
  const { data, error } = await client.rpc("get_my_archer_federation_licenses");
  if (error) throw new ArcherFederationLicenseError(error.message, error.code);
  if (!Array.isArray(data)) throw new ArcherFederationLicenseError("The federation license RPC returned invalid data");
  return data.map((item): ArcherFederationLicense => {
    if (item === null || typeof item !== "object" || Array.isArray(item)) {
      throw new ArcherFederationLicenseError("The federation license list contains invalid data");
    }
    const row = item as Record<string, unknown>;
    if (typeof row.license_id !== "string" || !UUID.test(row.license_id) ||
      typeof row.federation_name !== "string" || typeof row.license_number !== "string" ||
      !(row.season === null || typeof row.season === "string") ||
      !["active", "inactive", "expired"].includes(String(row.status))) {
      throw new ArcherFederationLicenseError("The federation license list contains invalid data");
    }
    return {
      licenseId: row.license_id,
      federationName: row.federation_name,
      licenseNumber: row.license_number,
      season: row.season,
      status: row.status as ArcherFederationLicense["status"],
    };
  });
}
