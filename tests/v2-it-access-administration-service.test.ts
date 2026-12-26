import assert from "node:assert/strict";
import test from "node:test";
import {
  getItAccessAdministrationStatus,
  ItAccessAdministrationError,
  setItAccessAdministrationAuthorization,
  type ItAccessAdministrationRpcClient,
} from "../lib/v2/organizations/it-access-administration-service";

const organizationId = "52000000-0000-4000-8000-000000000001";
const authorizationId = "52000000-0000-4000-8000-000000000002";
const managerId = "52000000-0000-4000-8000-000000000003";

function fakeClient(data: unknown, error: { message: string; code?: string } | null = null) {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  const client: ItAccessAdministrationRpcClient = {
    rpc: async (name, args) => {
      calls.push({ name, args });
      return { data, error };
    },
  };
  return { client, calls };
}

test("reads the scoped IT access-administration status", async () => {
  const { client, calls } = fakeClient({
    authorized: true,
    authorization_id: authorizationId,
    it_manager_account_id: managerId,
    authorized_at: "2026-12-26T18:00:00Z",
  });
  assert.deepEqual(await getItAccessAdministrationStatus(client, organizationId), {
    authorized: true,
    authorizationId,
    itManagerAccountId: managerId,
    authorizedAt: "2026-12-26T18:00:00Z",
  });
  assert.deepEqual(calls, [{
    name: "get_organization_it_access_administration_status",
    args: { p_organization_id: organizationId },
  }]);
});

test("rejects malformed status payloads and invalid organization IDs", async () => {
  const { client, calls } = fakeClient({ authorized: "yes" });
  await assert.rejects(getItAccessAdministrationStatus(client, organizationId), ItAccessAdministrationError);
  await assert.rejects(getItAccessAdministrationStatus(client, "bad-id"), ItAccessAdministrationError);
  assert.equal(calls.length, 1);
});

test("grants or revokes through the audited authorization RPC with a normalized reason", async () => {
  const { client, calls } = fakeClient(authorizationId);
  await setItAccessAdministrationAuthorization(client, {
    organizationId,
    authorized: true,
    reason: "  Autorisation validée par le Président  ",
  });
  assert.deepEqual(calls, [{
    name: "set_organization_it_access_administration_authorization",
    args: {
      p_organization_id: organizationId,
      p_authorized: true,
      p_reason: "Autorisation validée par le Président",
    },
  }]);
});

test("rejects invalid authorization decisions before calling the database", async () => {
  const { client, calls } = fakeClient(null);
  await assert.rejects(setItAccessAdministrationAuthorization(client, {
    organizationId,
    authorized: false,
    reason: " ",
  }), ItAccessAdministrationError);
  await assert.rejects(setItAccessAdministrationAuthorization(client, {
    organizationId: "bad-id",
    authorized: true,
    reason: "Valid reason",
  }), ItAccessAdministrationError);
  assert.equal(calls.length, 0);
});

test("preserves authorization errors returned by Supabase", async () => {
  const { client } = fakeClient(null, { message: "Only the active President may authorize", code: "42501" });
  await assert.rejects(
    setItAccessAdministrationAuthorization(client, {
      organizationId,
      authorized: true,
      reason: "Decision du Président",
    }),
    (error: unknown) => error instanceof ItAccessAdministrationError && error.code === "42501",
  );
});
