import { OrganizationServiceError, type OrganizationRpcClient } from "./organization-service";

export interface OrganizationPublicProfile {
  organizationId: string;
  acronym: string;
  initials: string;
  city: string;
  currentPresidentName: string;
  publicContactEmail: string;
  logoUrl: string | null;
  publicPhone: string | null;
  website: string | null;
  description: string | null;
  phoneIsPublic: boolean;
  websiteIsPublic: boolean;
  descriptionIsPublic: boolean;
}

export interface SaveOrganizationPublicProfileInput extends Omit<OrganizationPublicProfile, "organizationId"> {
  organizationId: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function optionalText(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new OrganizationServiceError("Invalid " + field + " returned by profile RPC");
  return value;
}

function parseProfile(value: unknown): OrganizationPublicProfile {
  if (!isRecord(value) ||
    typeof value.organization_id !== "string" ||
    typeof value.acronym !== "string" ||
    typeof value.initials !== "string" ||
    typeof value.city !== "string" ||
    typeof value.current_president_name !== "string" ||
    typeof value.public_contact_email !== "string" ||
    typeof value.phone_is_public !== "boolean" ||
    typeof value.website_is_public !== "boolean" ||
    typeof value.description_is_public !== "boolean") {
    throw new OrganizationServiceError("The organization public profile RPC returned an invalid profile");
  }
  return {
    organizationId: value.organization_id,
    acronym: value.acronym,
    initials: value.initials,
    city: value.city,
    currentPresidentName: value.current_president_name,
    publicContactEmail: value.public_contact_email,
    logoUrl: optionalText(value.logo_url, "logo URL"),
    publicPhone: optionalText(value.public_phone, "phone"),
    website: optionalText(value.website, "website"),
    description: optionalText(value.description, "description"),
    phoneIsPublic: value.phone_is_public,
    websiteIsPublic: value.website_is_public,
    descriptionIsPublic: value.description_is_public,
  };
}

function validateInput(input: SaveOrganizationPublicProfileInput): void {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.organizationId)) {
    throw new OrganizationServiceError("organizationId must be a valid UUID");
  }
  const fields: Array<[string, string, number, number]> = [
    ["acronym", input.acronym, 1, 32],
    ["initials", input.initials, 1, 12],
    ["city", input.city, 2, 120],
    ["currentPresidentName", input.currentPresidentName, 2, 160],
  ];
  for (const [name, value, min, max] of fields) {
    if (typeof value !== "string" || value.trim().length < min || value.trim().length > max) {
      throw new OrganizationServiceError(name + " must contain " + min + " to " + max + " characters");
    }
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.publicContactEmail.trim())) {
    throw new OrganizationServiceError("A valid public contact email is required");
  }
  if (input.logoUrl && (!/^https:\/\//i.test(input.logoUrl) || input.logoUrl.length > 2048)) {
    throw new OrganizationServiceError("Logo URL must use HTTPS");
  }
  if (input.publicPhone && (input.publicPhone.trim().length < 3 || input.publicPhone.trim().length > 40)) {
    throw new OrganizationServiceError("Public phone must contain 3 to 40 characters");
  }
  if (input.website && (!/^https:\/\//i.test(input.website) || input.website.length > 2048)) {
    throw new OrganizationServiceError("Website URL must use HTTPS");
  }
  if (input.description && input.description.length > 3000) {
    throw new OrganizationServiceError("Description must not exceed 3000 characters");
  }
}

export async function getMyOrganizationPublicProfile(
  client: OrganizationRpcClient,
  organizationId: string,
): Promise<OrganizationPublicProfile> {
  const result = await client.rpc("get_my_organization_public_profile", { p_organization_id: organizationId });
  if (result.error) throw new OrganizationServiceError(result.error.message, result.error.code);
  return parseProfile(result.data);
}

export async function saveMyOrganizationPublicProfile(
  client: OrganizationRpcClient,
  input: SaveOrganizationPublicProfileInput,
): Promise<void> {
  validateInput(input);
  const result = await client.rpc("save_my_organization_public_profile", {
    p_organization_id: input.organizationId,
    p_acronym: input.acronym.trim(),
    p_initials: input.initials.trim(),
    p_city: input.city.trim(),
    p_current_president_name: input.currentPresidentName.trim(),
    p_public_contact_email: input.publicContactEmail.trim(),
    p_logo_url: input.logoUrl?.trim() || null,
    p_public_phone: input.publicPhone?.trim() || null,
    p_website: input.website?.trim() || null,
    p_description: input.description?.trim() || null,
    p_phone_is_public: input.phoneIsPublic,
    p_website_is_public: input.websiteIsPublic,
    p_description_is_public: input.descriptionIsPublic,
  });
  if (result.error) throw new OrganizationServiceError(result.error.message, result.error.code);
}


export interface PublicOrganizationProfile {
  organizationId: string;
  displayName: string;
  acronym: string;
  initials: string;
  city: string;
  currentPresidentName: string;
  publicContactEmail: string;
  logoUrl: string | null;
  publicPhone: string | null;
  website: string | null;
  description: string | null;
}

export async function getPublicOrganizationProfile(
  client: OrganizationRpcClient,
  organizationId: string,
): Promise<PublicOrganizationProfile | null> {
  const result = await client.rpc("get_public_organization_profile", {
    p_organization_id: organizationId,
  });
  if (result.error) throw new OrganizationServiceError(result.error.message, result.error.code);
  if (result.data === null) return null;
  if (!isRecord(result.data) ||
    typeof result.data.organization_id !== "string" ||
    typeof result.data.display_name !== "string" ||
    typeof result.data.acronym !== "string" ||
    typeof result.data.initials !== "string" ||
    typeof result.data.city !== "string" ||
    typeof result.data.current_president_name !== "string" ||
    typeof result.data.public_contact_email !== "string") {
    throw new OrganizationServiceError("The public organization profile RPC returned an invalid profile");
  }
  return {
    organizationId: result.data.organization_id,
    displayName: result.data.display_name,
    acronym: result.data.acronym,
    initials: result.data.initials,
    city: result.data.city,
    currentPresidentName: result.data.current_president_name,
    publicContactEmail: result.data.public_contact_email,
    logoUrl: optionalText(result.data.logo_url, "logo URL"),
    publicPhone: optionalText(result.data.public_phone, "phone"),
    website: optionalText(result.data.website, "website"),
    description: optionalText(result.data.description, "description"),
  };
}
