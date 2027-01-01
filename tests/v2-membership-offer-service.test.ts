import assert from "node:assert/strict";
import test from "node:test";
import { listMyMembershipOffers, listPublicMembershipOffers, saveMembershipOffer, MembershipOfferServiceError, type MembershipOfferRpcClient } from "../lib/v2/organizations/membership-offer-service";
const org = "52000000-0000-4000-8000-000000000001";
const offer = "52000000-0000-4000-8000-000000000002";
function client(data: unknown, error: { message: string; code?: string } | null = null): MembershipOfferRpcClient & { calls: Array<{ name: string; args?: Record<string, unknown> }> } {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return { calls, rpc: async (name, args) => { calls.push({ name, args }); return { data, error }; } };
}
test("parses organization-managed offers including inactive records", async () => {
  const c = client([{ offer_id: offer, label: "Adulte", description: null, amount_cents: 8500, currency: "EUR", period_label: "Saison 2026-2027", display_order: 1, is_active: false }]);
  const result = await listMyMembershipOffers(c, org);
  assert.equal(result[0].amountCents, 8500);
  assert.equal(result[0].isActive, false);
});
test("public offers are parsed as active and do not require an is_active field", async () => {
  const c = client([{ offer_id: offer, label: "Jeune", description: "Tarif réduit", amount_cents: 3000, currency: "EUR", period_label: "2026-2027", display_order: 0 }]);
  assert.equal((await listPublicMembershipOffers(c, org))[0].isActive, true);
});
test("rejects malformed identifiers and malformed database data", async () => {
  await assert.rejects(listPublicMembershipOffers(client([]), "bad"), MembershipOfferServiceError);
  await assert.rejects(listPublicMembershipOffers(client([{ offer_id: "bad" }]), org), /invalid offer data/);
});
test("saves a validated offer through the scoped database function", async () => {
  const c = client(offer);
  assert.equal(await saveMembershipOffer(c, { organizationId: org, label: "Adulte", amountCents: 8500, periodLabel: "2026-2027", isActive: true }), offer);
  assert.equal(c.calls[0].name, "save_organization_membership_offer");
  assert.equal(c.calls[0].args?.p_amount_cents, 8500);
});
test("rejects invalid amounts before calling the database", async () => {
  const c = client(offer);
  await assert.rejects(saveMembershipOffer(c, { organizationId: org, label: "Adulte", amountCents: -1, periodLabel: "2026-2027", isActive: true }), MembershipOfferServiceError);
  assert.equal(c.calls.length, 0);
});
