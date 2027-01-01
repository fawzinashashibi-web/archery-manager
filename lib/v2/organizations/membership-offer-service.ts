/** Organization-managed membership offers and public fee information. */
export interface MembershipOfferRpcClient {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
}
export class MembershipOfferServiceError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "MembershipOfferServiceError";
    this.code = code;
  }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
async function call(client: MembershipOfferRpcClient, name: string, args: Record<string, unknown>): Promise<unknown> {
  const result = await client.rpc(name, args);
  if (result.error) throw new MembershipOfferServiceError(result.error.message, result.error.code);
  return result.data;
}
export interface MembershipOffer {
  offerId: string;
  label: string;
  description: string | null;
  amountCents: number;
  currency: "EUR";
  periodLabel: string;
  displayOrder: number;
  isActive: boolean;
}
function parseOffers(value: unknown, includeInactive: boolean): MembershipOffer[] {
  if (!Array.isArray(value)) throw new MembershipOfferServiceError("Membership offers RPC returned an invalid list");
  return value.map((item) => {
    if (!isRecord(item) ||
      typeof item.offer_id !== "string" || !UUID.test(item.offer_id) ||
      typeof item.label !== "string" || item.label.length < 2 ||
      !(item.description === null || typeof item.description === "string") ||
      typeof item.amount_cents !== "number" || !Number.isInteger(item.amount_cents) || item.amount_cents < 0 ||
      item.currency !== "EUR" ||
      typeof item.period_label !== "string" ||
      typeof item.display_order !== "number" || !Number.isInteger(item.display_order) ||
      (includeInactive && typeof item.is_active !== "boolean")) {
      throw new MembershipOfferServiceError("Membership offers RPC returned invalid offer data");
    }
    return {
      offerId: item.offer_id,
      label: item.label,
      description: item.description,
      amountCents: item.amount_cents,
      currency: "EUR",
      periodLabel: item.period_label,
      displayOrder: item.display_order,
      isActive: includeInactive ? item.is_active as boolean : true,
    };
  });
}
export async function listMyMembershipOffers(client: MembershipOfferRpcClient, organizationId: string): Promise<MembershipOffer[]> {
  if (!UUID.test(organizationId)) throw new MembershipOfferServiceError("organizationId must be a valid UUID");
  return parseOffers(await call(client, "get_my_organization_membership_offers", { p_organization_id: organizationId }), true);
}
export async function listPublicMembershipOffers(client: MembershipOfferRpcClient, organizationId: string): Promise<MembershipOffer[]> {
  if (!UUID.test(organizationId)) throw new MembershipOfferServiceError("organizationId must be a valid UUID");
  return parseOffers(await call(client, "get_public_organization_membership_offers", { p_organization_id: organizationId }), false);
}
export async function saveMembershipOffer(client: MembershipOfferRpcClient, input: {
  organizationId: string; offerId?: string | null; label: string; description?: string | null;
  amountCents: number; periodLabel: string; displayOrder?: number; isActive: boolean;
}): Promise<string> {
  if (!UUID.test(input.organizationId) || (input.offerId && !UUID.test(input.offerId))) {
    throw new MembershipOfferServiceError("Organization and offer identifiers must be valid UUIDs");
  }
  const label = input.label.trim(), description = input.description?.trim() || null, periodLabel = input.periodLabel.trim();
  const displayOrder = input.displayOrder ?? 0;
  if (label.length < 2 || label.length > 80 || (description && description.length > 500) ||
      !Number.isInteger(input.amountCents) || input.amountCents < 0 || input.amountCents > 10000000 ||
      periodLabel.length < 2 || periodLabel.length > 80 ||
      !Number.isInteger(displayOrder) || displayOrder < 0 || displayOrder > 1000) {
    throw new MembershipOfferServiceError("Membership offer values are invalid");
  }
  const result = await call(client, "save_organization_membership_offer", {
    p_organization_id: input.organizationId, p_offer_id: input.offerId ?? null,
    p_label: label, p_description: description, p_amount_cents: input.amountCents,
    p_period_label: periodLabel, p_display_order: displayOrder, p_is_active: input.isActive,
  });
  if (typeof result !== "string" || !UUID.test(result)) throw new MembershipOfferServiceError("Membership offer RPC returned an invalid identifier");
  return result;
}
