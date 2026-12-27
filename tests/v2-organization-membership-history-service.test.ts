import assert from "node:assert/strict";
import test from "node:test";
import {
  listOrganizationMembershipHistory,
  OrganizationMembershipHistoryError,
  type OrganizationMembershipHistoryRpcClient,
} from "../lib/v2/organizations/membership-history-service";
const organizationId = "66000000-0000-4000-8000-000000000001";
const membershipId = "66000000-0000-4000-8000-000000000002";
const accountId = "66000000-0000-4000-8000-000000000003";
const actorId = "66000000-0000-4000-8000-000000000004";
function client(data: unknown, error: { message: string; code?: string } | null = null) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const rpcClient: OrganizationMembershipHistoryRpcClient = {
    async rpc(name, args) { calls.push({ name, args }); return { data, error }; },
  };
  return { rpcClient, calls };
}
test("parses an immutable membership event with actor and origin", async () => {
  const { rpcClient, calls } = client([{
    event_id: "23", membership_id: membershipId, account_id: accountId,
    member_email: "member@example.test", event_type: "resignation_recorded",
    effective_on: "2026-12-27", actor_account_id: actorId,
    actor_email: "member@example.test", source_kind: "member_declaration",
    reason: null, recorded_at: "2026-12-27T10:00:00Z",
  }]);
  const events = await listOrganizationMembershipHistory(rpcClient, organizationId);
  assert.equal(events.length, 1);
  assert.equal(events[0].eventId, 23);
  assert.equal(events[0].eventType, "resignation_recorded");
  assert.equal(events[0].sourceKind, "member_declaration");
  assert.equal(calls[0].name, "get_organization_membership_events");
  assert.equal(calls[0].args?.p_limit, 100);
});
test("rejects malformed identifiers, event rows and history limits", async () => {
  await assert.rejects(() => listOrganizationMembershipHistory(client([]).rpcClient, "bad"), OrganizationMembershipHistoryError);
  await assert.rejects(() => listOrganizationMembershipHistory(client([{}]).rpcClient, organizationId), OrganizationMembershipHistoryError);
  await assert.rejects(() => listOrganizationMembershipHistory(client([]).rpcClient, organizationId, 201), OrganizationMembershipHistoryError);
});
test("preserves database authorization failures", async () => {
  await assert.rejects(
    () => listOrganizationMembershipHistory(client(null, { message: "Not authorized", code: "42501" }).rpcClient, organizationId),
    (error: unknown) => error instanceof OrganizationMembershipHistoryError && error.code === "42501",
  );
});
