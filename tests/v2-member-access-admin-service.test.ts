import assert from "node:assert/strict";
import test from "node:test";
import {
  listOrganizationMemberAccess,
  listOrganizationMemberAccessEvents,
  manageOrganizationMemberAccess,
  OrganizationMemberAccessError,
  type OrganizationMemberAccessRpcClient,
} from "../lib/v2/organizations/member-access-admin-service";

const organizationId = "65000000-0000-4000-8000-000000000001";
const membershipId = "65000000-0000-4000-8000-000000000002";
const grantId = "65000000-0000-4000-8000-000000000003";
function client(data: unknown, error: { message: string; code?: string } | null = null) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const rpcClient: OrganizationMemberAccessRpcClient = {
    async rpc(name, args) { calls.push({ name, args }); return { data, error }; },
  };
  return { rpcClient, calls };
}
test("lists and strictly parses active and ungranted member access", async () => {
  const { rpcClient, calls } = client([
    { membership_id: membershipId, account_id: organizationId, member_email: "member@example.test", joined_on: "2026-01-01", access_grant_id: grantId, access_status: "active" },
    { membership_id: "65000000-0000-4000-8000-000000000004", account_id: "65000000-0000-4000-8000-000000000005", member_email: null, joined_on: "2026-02-01", access_grant_id: null, access_status: null },
  ]);
  const result = await listOrganizationMemberAccess(rpcClient, organizationId);
  assert.equal(result.length, 2);
  assert.equal(result[0].accessStatus, "active");
  assert.equal(result[1].accessStatus, null);
  assert.equal(calls[0].name, "get_organization_member_access_admin_list");
});
test("rejects malformed identifiers and malformed RPC rows", async () => {
  await assert.rejects(() => listOrganizationMemberAccess(client([]).rpcClient, "invalid"), OrganizationMemberAccessError);
  await assert.rejects(() => listOrganizationMemberAccess(client([{}]).rpcClient, organizationId), OrganizationMemberAccessError);
});
test("sends a normalized access transition and validates the returned grant ID", async () => {
  const { rpcClient, calls } = client(grantId);
  assert.equal(await manageOrganizationMemberAccess(rpcClient, {
    organizationId, membershipId, action: "suspend", reason: "  Suspension temporaire  ",
  }), grantId);
  assert.deepEqual(calls[0], {
    name: "manage_organization_member_access",
    args: { p_organization_id: organizationId, p_membership_id: membershipId, p_action: "suspend", p_reason: "Suspension temporaire" },
  });
});
test("rejects invalid actions, identifiers, reasons and malformed return values", async () => {
  const rpcClient = client("not-a-uuid").rpcClient;
  await assert.rejects(() => manageOrganizationMemberAccess(rpcClient, { organizationId, membershipId, action: "grant", reason: "ok" }), OrganizationMemberAccessError);
  await assert.rejects(() => manageOrganizationMemberAccess(rpcClient, { organizationId, membershipId, action: "other" as never, reason: "valid reason" }), OrganizationMemberAccessError);
  await assert.rejects(() => manageOrganizationMemberAccess(rpcClient, { organizationId, membershipId, action: "grant", reason: "valid reason" }), OrganizationMemberAccessError);
});
test("preserves Supabase authorization errors", async () => {
  await assert.rejects(
    () => listOrganizationMemberAccess(client(null, { message: "Not authorized", code: "42501" }).rpcClient, organizationId),
    (error: unknown) => error instanceof OrganizationMemberAccessError && error.code === "42501",
  );
});

test("lists immutable access decisions with actor, subject, reason and date", async () => {
  const { rpcClient, calls } = client([{
    event_id: "17",
    membership_id: membershipId,
    account_id: organizationId,
    member_email: "member@example.test",
    event_type: "access_suspended",
    actor_account_id: grantId,
    actor_email: "president@example.test",
    reason: "Suspension décidée par le bureau",
    recorded_at: "2026-12-27T10:00:00Z",
  }]);
  const events = await listOrganizationMemberAccessEvents(rpcClient, organizationId);
  assert.equal(events[0].eventId, 17);
  assert.equal(events[0].eventType, "access_suspended");
  assert.equal(events[0].actorEmail, "president@example.test");
  assert.equal(calls[0].name, "get_organization_member_access_events");
  assert.equal(calls[0].args?.p_limit, 100);
});
test("rejects malformed access history and unsupported history limits", async () => {
  await assert.rejects(() => listOrganizationMemberAccessEvents(client([]).rpcClient, organizationId, 0), OrganizationMemberAccessError);
  await assert.rejects(() => listOrganizationMemberAccessEvents(client([{}]).rpcClient, organizationId), OrganizationMemberAccessError);
});
