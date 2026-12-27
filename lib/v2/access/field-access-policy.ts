/**
 * Archery Manager V2 — field-level access policy.
 *
 * Visibility is deliberately separate from write permissions. A field may be
 * hidden from the public while remaining readable by a specifically authorized
 * entity for a declared purpose. Server-side adapters must use this resolver
 * (or an equivalent database policy) before returning field values.
 */

export type AccessAudience =
  | "public"
  | "authenticated_users"
  | "other_archers"
  | "affiliated_organization"
  | "authorized_entity"
  | "central_operations";

export type AccessPurpose =
  | "profile_display"
  | "competition_category"
  | "membership_administration"
  | "safety_emergency"
  | "account_support";

export type FieldAccessPolicy =
  | { kind: "required_public" }
  | {
      kind: "owner_configurable";
      audiences: AccessAudience[];
      purposes?: AccessPurpose[];
    }
  | {
      kind: "restricted";
      audiences: AccessAudience[];
      purposes: AccessPurpose[];
    }
  | {
      kind: "owner_configurable_restricted";
      requiredAudiences: AccessAudience[];
      configurableAudiences: AccessAudience[];
      enabledAudiences: AccessAudience[];
      purposes: AccessPurpose[];
    }
  | { kind: "owner_only" };

export interface FieldAccessContext {
  isOwner?: boolean;
  audiences: readonly AccessAudience[];
  purpose?: AccessPurpose;
}

export type FieldAccessDecision =
  | { allowed: true; reason: "owner" | "required_public" | "audience_match" }
  | {
      allowed: false;
      reason: "owner_only" | "audience_not_authorized" | "purpose_not_authorized";
    };

const AUDIENCES = new Set<AccessAudience>([
  "public",
  "authenticated_users",
  "other_archers",
  "affiliated_organization",
  "authorized_entity",
  "central_operations",
]);

const PURPOSES = new Set<AccessPurpose>([
  "profile_display",
  "competition_category",
  "membership_administration",
  "safety_emergency",
  "account_support",
]);

export function resolveFieldAccess(
  policy: FieldAccessPolicy,
  context: FieldAccessContext,
): FieldAccessDecision {
  if (context.isOwner) return { allowed: true, reason: "owner" };
  if (policy.kind === "required_public") {
    return { allowed: true, reason: "required_public" };
  }
  if (policy.kind === "owner_only") {
    return { allowed: false, reason: "owner_only" };
  }
  if (policy.kind === "owner_configurable_restricted") {
    if (!context.purpose || !policy.purposes.includes(context.purpose)) {
      return { allowed: false, reason: "purpose_not_authorized" };
    }
    const permitted = [...policy.requiredAudiences, ...policy.enabledAudiences];
    return permitted.some((audience) => context.audiences.includes(audience))
      ? { allowed: true, reason: "audience_match" }
      : { allowed: false, reason: "audience_not_authorized" };
  }
  if (policy.purposes && (!context.purpose || !policy.purposes.includes(context.purpose))) {
    return { allowed: false, reason: "purpose_not_authorized" };
  }
  if (!policy.audiences.some((audience) => context.audiences.includes(audience))) {
    return { allowed: false, reason: "audience_not_authorized" };
  }
  return { allowed: true, reason: "audience_match" };
}

export function validateFieldAccessPolicy(value: unknown): value is FieldAccessPolicy {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const policy = value as Record<string, unknown>;

  if (policy.kind === "required_public" || policy.kind === "owner_only") {
    return Object.keys(policy).length === 1;
  }
  if (policy.kind === "owner_configurable_restricted") {
    const requiredAudiences = policy.requiredAudiences;
    const configurableAudiences = policy.configurableAudiences;
    const enabledAudiences = policy.enabledAudiences;
    const purposes = policy.purposes;
    const validList = (items: unknown): items is string[] =>
      Array.isArray(items) && items.every(
        (item) => typeof item === "string" && AUDIENCES.has(item as AccessAudience),
      ) && new Set(items).size === items.length;
    return validList(requiredAudiences) &&
      validList(configurableAudiences) &&
      validList(enabledAudiences) &&
      Array.isArray(purposes) &&
      purposes.length > 0 &&
      purposes.every((purpose) => typeof purpose === "string" && PURPOSES.has(purpose as AccessPurpose)) &&
      new Set(purposes).size === purposes.length &&
      enabledAudiences.every((audience) => configurableAudiences.includes(audience)) &&
      requiredAudiences.every((audience) => !configurableAudiences.includes(audience));
  }
  if (policy.kind !== "owner_configurable" && policy.kind !== "restricted") return false;
  if (!Array.isArray(policy.audiences) || policy.audiences.length === 0) return false;
  if (
    !policy.audiences.every(
      (audience) => typeof audience === "string" && AUDIENCES.has(audience as AccessAudience),
    )
  ) return false;
  if (new Set(policy.audiences).size !== policy.audiences.length) return false;

  if (policy.kind === "restricted" && !Array.isArray(policy.purposes)) return false;
  if (policy.purposes !== undefined) {
    if (
      !Array.isArray(policy.purposes) ||
      policy.purposes.length === 0 ||
      !policy.purposes.every(
        (purpose) => typeof purpose === "string" && PURPOSES.has(purpose as AccessPurpose),
      ) ||
      new Set(policy.purposes).size !== policy.purposes.length
    ) return false;
  }
  return true;
}

/** Organization identity fields are public; Archer name and city are public by default, while other personal fields remain restricted. */
export const ORGANIZATION_FIELD_POLICIES = {
  displayName: { kind: "required_public" },
  acronym: { kind: "required_public" },
  initials: { kind: "required_public" },
  city: { kind: "required_public" },
  currentPresidentName: { kind: "required_public" },
  publicContactEmail: { kind: "required_public" },
  legalName: {
    kind: "owner_configurable",
    audiences: ["central_operations"],
  },
  publicPhone: {
    kind: "owner_configurable",
    audiences: ["public"],
    purposes: ["profile_display"],
  },
  website: {
    kind: "owner_configurable",
    audiences: ["public"],
    purposes: ["profile_display"],
  },
  description: {
    kind: "owner_configurable",
    audiences: ["public", "authenticated_users"],
    purposes: ["profile_display"],
  },
  internalNotes: { kind: "owner_only" },
} satisfies Record<string, FieldAccessPolicy>;

export const ARCHER_FIELD_POLICIES = {
  firstName: {
    kind: "owner_configurable_restricted",
    requiredAudiences: [],
    configurableAudiences: ["public", "other_archers"],
    enabledAudiences: ["public", "other_archers"],
    purposes: ["profile_display"],
  },
  lastName: {
    kind: "owner_configurable_restricted",
    requiredAudiences: [],
    configurableAudiences: ["public", "other_archers"],
    enabledAudiences: ["public", "other_archers"],
    purposes: ["profile_display"],
  },
  city: {
    kind: "owner_configurable_restricted",
    requiredAudiences: [],
    configurableAudiences: ["public", "other_archers"],
    enabledAudiences: ["public", "other_archers"],
    purposes: ["profile_display"],
  },
  department: {
    kind: "owner_configurable_restricted",
    requiredAudiences: [],
    configurableAudiences: ["public", "other_archers"],
    enabledAudiences: [],
    purposes: ["profile_display"],
  },
  country: {
    kind: "owner_configurable_restricted",
    requiredAudiences: [],
    configurableAudiences: ["public", "other_archers"],
    enabledAudiences: [],
    purposes: ["profile_display"],
  },
  birthDate: {
    kind: "owner_configurable_restricted",
    requiredAudiences: ["affiliated_organization"],
    configurableAudiences: ["public", "other_archers", "authorized_entity"],
    enabledAudiences: [],
    purposes: ["membership_administration", "competition_category", "account_support"],
  },
  profilePhoto: {
    kind: "owner_configurable_restricted",
    requiredAudiences: ["affiliated_organization"],
    configurableAudiences: ["public", "other_archers", "authorized_entity"],
    enabledAudiences: [],
    purposes: ["membership_administration", "profile_display"],
  },
  licenseNumbers: {
    kind: "owner_configurable_restricted",
    requiredAudiences: ["affiliated_organization"],
    configurableAudiences: ["public", "other_archers", "authorized_entity"],
    enabledAudiences: [],
    purposes: ["membership_administration", "competition_category", "profile_display"],
  },
  streetAddress: { kind: "owner_only" },
  contactEmail: {
    kind: "owner_configurable_restricted",
    requiredAudiences: ["affiliated_organization"],
    configurableAudiences: [],
    enabledAudiences: [],
    purposes: ["membership_administration"],
  },
  emergencyContact: {
    kind: "restricted",
    audiences: ["affiliated_organization", "central_operations"],
    purposes: ["safety_emergency"],
  },
} satisfies Record<string, FieldAccessPolicy>;

export const FEDERATION_FIELD_POLICIES = {
  displayName: { kind: "required_public" },
  acronym: { kind: "required_public" },
  initials: { kind: "required_public" },
  city: { kind: "required_public" },
  currentPresidentName: { kind: "required_public" },
  publicContactEmail: { kind: "required_public" },
  publicPhone: {
    kind: "owner_configurable",
    audiences: ["public"],
    purposes: ["profile_display"],
  },
  website: {
    kind: "owner_configurable",
    audiences: ["public"],
    purposes: ["profile_display"],
  },
  internalNotes: { kind: "owner_only" },
} satisfies Record<string, FieldAccessPolicy>;


/**
 * Applies an owner's audience choices without allowing mandatory access to be
 * removed or access to be granted to audiences outside the field's policy.
 */
export function updateConfigurableAudiences(
  policy: FieldAccessPolicy,
  selectedAudiences: readonly AccessAudience[],
): FieldAccessPolicy {
  if (
    policy.kind !== "owner_configurable_restricted" ||
    selectedAudiences.length !== new Set(selectedAudiences).size ||
    selectedAudiences.some((audience) => !policy.configurableAudiences.includes(audience))
  ) {
    throw new Error("Invalid configurable audience selection");
  }

  return {
    ...policy,
    enabledAudiences: [...selectedAudiences],
  };
}
