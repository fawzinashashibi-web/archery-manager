import assert from "node:assert/strict";
import test from "node:test";
import {
  createOrganization,
  listMyOrganizations,
  OrganizationServiceError,
  type OrganizationRpcClient,
  type OrganizationRpcResult,
} from "../lib/v2/organizations/organization-service";

const organizationId = "52000000-0000-4000-8000-000000000001";

function fakeClient(
  response: OrganizationRpcResult,
): OrganizationRpcClient & { calls: Array<{ name: string; args?: Record<string, unknown> }> } {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push({ name, args });
      return response;
    },
  };
}

test("creates an organization through the authenticated draft RPC", async () => {
  const client = fakeClient({ data: organizationId, error: null });
  const result = await createOrganization(client, {
    displayName: "  Club des Archers  ",
    legalName: "  Association des Archers  ",
  });

  assert.equal(result, organizationId);
  assert.deepEqual(client.calls, [{
    name: "create_organization",
    args: {
      p_display_name: "Club des Archers",
      p_legal_name: "Association des Archers",
    },
  }]);
});

test("normalizes an omitted legal name to null", async () => {
  const client = fakeClient({ data: organizationId, error: null });
  await createOrganization(client, { displayName: "Club des Archers" });
  assert.equal(client.calls[0].args?.p_legal_name, null);
});

test("rejects invalid names before calling the database", async () => {
  const client = fakeClient({ data: organizationId, error: null });

  await assert.rejects(
    createOrganization(client, { displayName: " " }),
    OrganizationServiceError,
  );
  await assert.rejects(
    createOrganization(client, { displayName: "Club", legalName: "x" }),
    OrganizationServiceError,
  );
  assert.equal(client.calls.length, 0);
});

test("surfaces creation RPC errors without masking authorization details", async () => {
  const client = fakeClient({
    data: null,
    error: { message: "An active personal account is required", code: "42501" },
  });

  await assert.rejects(
    createOrganization(client, { displayName: "Club des Archers" }),
    (error: unknown) =>
      error instanceof OrganizationServiceError &&
      error.code === "42501" &&
      error.message.includes("active personal account"),
  );
});

test("lists only the organizations returned by the account-scoped RPC", async () => {
  const client = fakeClient({
    data: [{
      organization_id: organizationId,
      display_name: "Club des Archers",
      legal_name: null,
      verification_status: "draft",
      responsibilities: ["president"],
      is_provisional: true,
    }],
    error: null,
  });

  const result = await listMyOrganizations(client);
  assert.deepEqual(result, [{
    organizationId,
    displayName: "Club des Archers",
    legalName: null,
    verificationStatus: "draft",
    responsibilities: ["president"],
    isProvisional: true,
  }]);
  assert.deepEqual(client.calls, [{ name: "get_my_organizations", args: undefined }]);
});

test("rejects malformed or privacy-incompatible list payloads", async () => {
  const malformed = fakeClient({
    data: [{
      organization_id: organizationId,
      display_name: "Club des Archers",
      legal_name: null,
      verification_status: "draft",
      responsibilities: ["president", "unknown_role"],
      is_provisional: true,
    }],
    error: null,
  });

  await assert.rejects(
    listMyOrganizations(malformed),
    /invalid organization/,
  );

  const notAnArray = fakeClient({ data: null, error: null });
  await assert.rejects(listMyOrganizations(notAnArray), /invalid list/);
});

test("updates only the supplied draft identity fields through the scoped RPC", async () => {
  const client = fakeClient({ data: null, error: null });
  const { updateOrganizationDraft } = await import("../lib/v2/organizations/organization-service");
  await updateOrganizationDraft(client, {
    organizationId,
    displayName: "  Updated club  ",
    legalName: "  Updated legal identity  ",
  });

  assert.deepEqual(client.calls, [{
    name: "update_my_organization_draft",
    args: {
      p_organization_id: organizationId,
      p_display_name: "Updated club",
      p_legal_name: "Updated legal identity",
    },
  }]);
});

test("rejects malformed draft identifiers and names before calling the database", async () => {
  const client = fakeClient({ data: null, error: null });
  const { updateOrganizationDraft } = await import("../lib/v2/organizations/organization-service");

  await assert.rejects(
    updateOrganizationDraft(client, {
      organizationId: "not-a-uuid",
      displayName: "Valid club",
    }),
    OrganizationServiceError,
  );
  await assert.rejects(
    updateOrganizationDraft(client, {
      organizationId,
      displayName: " ",
    }),
    OrganizationServiceError,
  );
  assert.equal(client.calls.length, 0);
});

test("surfaces draft update authorization failures", async () => {
  const client = fakeClient({
    data: null,
    error: { message: "Draft organization not found or you are not its active provisional President", code: "42501" },
  });
  const { updateOrganizationDraft } = await import("../lib/v2/organizations/organization-service");

  await assert.rejects(
    updateOrganizationDraft(client, {
      organizationId,
      displayName: "Updated club",
    }),
    (error: unknown) =>
      error instanceof OrganizationServiceError &&
      error.code === "42501",
  );
});
