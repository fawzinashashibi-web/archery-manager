import assert from "node:assert/strict";
import test from "node:test";
import {
  assignOrganizationResponsibility,
  endOrganizationResponsibility,
  getOrganizationResponsibilityManagement,
  ResponsibilityManagementError,
  type ResponsibilityRpcClient,
} from "../lib/v2/organizations/responsibility-management-service";

const organizationId = "52000000-0000-4000-8000-000000000001";
const accountId = "52000000-0000-4000-8000-000000000002";
const assignmentId = "52000000-0000-4000-8000-000000000003";

type RpcResponse = { data: unknown; error: { message: string; code?: string } | null };
function client(response: RpcResponse): ResponsibilityRpcClient & {
  calls: Array<{ name: string; args?: Record<string, unknown> }>;
} {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push({ name, args });
      return name === "can_manage_organization_responsibilities" || name === "can_revoke_organization_responsibilities"
        ? { data: true, error: response.error }
        : response;
    },
  };
}
const activeAssignment = {
  assignment_id: assignmentId, account_id: accountId, email: "president@example.test",
  office_code: "president", assigned_on: "2026-01-15", status: "active",
  ended_on: null, end_reason: null,
};

test("reads active and ended responsibility assignments through the President-scoped RPC", async () => {
  const rpc = client({
    data: {
      organization_id: organizationId, display_name: "Club des Archers", verification_status: "verified",
      assignments: [
        activeAssignment,
        {
          assignment_id: "52000000-0000-4000-8000-000000000004",
          account_id: "52000000-0000-4000-8000-000000000005",
          email: "former-secretary@example.test", office_code: "secretary",
          assigned_on: "2025-01-15", status: "ended", ended_on: "2025-12-31",
          end_reason: "Fin de mandat",
        },
      ],
      eligible_members: [{ account_id: accountId, email: "president@example.test" }],
    },
    error: null,
  });
  const data = await getOrganizationResponsibilityManagement(rpc, organizationId);
  assert.equal(data.canManage, true);
  assert.equal(data.canRevoke, true);
  assert.deepEqual(data.assignments, [
    {
      assignmentId, accountId, email: "president@example.test", responsibilityCode: "president",
      assignedOn: "2026-01-15", status: "active", endedOn: null, endReason: null,
    },
    {
      assignmentId: "52000000-0000-4000-8000-000000000004",
      accountId: "52000000-0000-4000-8000-000000000005",
      email: "former-secretary@example.test", responsibilityCode: "secretary",
      assignedOn: "2025-01-15", status: "ended", endedOn: "2025-12-31", endReason: "Fin de mandat",
    },
  ]);
  assert.deepEqual(rpc.calls, [
    { name: "get_organization_responsibility_management", args: { p_organization_id: organizationId } },
    { name: "can_manage_organization_responsibilities", args: { p_organization_id: organizationId } },
    { name: "can_revoke_organization_responsibilities", args: { p_organization_id: organizationId } },
  ]);
});

test("rejects malformed organization identifiers before reading", async () => {
  const rpc = client({ data: null, error: null });
  await assert.rejects(getOrganizationResponsibilityManagement(rpc, "not-a-uuid"), ResponsibilityManagementError);
  assert.equal(rpc.calls.length, 0);
});

test("rejects malformed responsibility and eligible-member history payloads", async () => {
  const invalidAssignment = client({
    data: { organization_id: organizationId, display_name: "Club", verification_status: "draft",
      assignments: [{ ...activeAssignment, status: "ended" }], eligible_members: [] },
    error: null,
  });
  await assert.rejects(getOrganizationResponsibilityManagement(invalidAssignment, organizationId), /history is invalid/);
  const invalidMember = client({
    data: { organization_id: organizationId, display_name: "Club", verification_status: "draft",
      assignments: [], eligible_members: [{ account_id: "bad", email: null }] },
    error: null,
  });
  await assert.rejects(getOrganizationResponsibilityManagement(invalidMember, organizationId), /eligible member list is invalid/);
  const wrongOrganization = client({
    data: { organization_id: accountId, display_name: "Club", verification_status: "draft",
      assignments: [], eligible_members: [] },
    error: null,
  });
  await assert.rejects(getOrganizationResponsibilityManagement(wrongOrganization, organizationId), /invalid data/);
});

test("preserves database authorization errors when reading responsibilities", async () => {
  const rpc = client({ data: null, error: { message: "Only the active President may manage application responsibilities", code: "42501" } });
  await assert.rejects(getOrganizationResponsibilityManagement(rpc, organizationId),
    (error: unknown) => error instanceof ResponsibilityManagementError && error.code === "42501" && error.message.includes("active President"));
});

test("assigns an application responsibility using only the scoped RPC arguments", async () => {
  const rpc = client({ data: assignmentId, error: null });
  assert.equal(await assignOrganizationResponsibility(rpc, { organizationId, accountId, responsibilityCode: "it_manager" }), assignmentId);
  assert.deepEqual(rpc.calls, [{
    name: "assign_organization_application_responsibility",
    args: { p_organization_id: organizationId, p_account_id: accountId, p_responsibility_code: "it_manager" },
  }]);
});

test("rejects invalid nomination identifiers and responsibility codes before RPC", async () => {
  const rpc = client({ data: assignmentId, error: null });
  await assert.rejects(assignOrganizationResponsibility(rpc, { organizationId: "bad", accountId, responsibilityCode: "secretary" }), ResponsibilityManagementError);
  await assert.rejects(assignOrganizationResponsibility(rpc, { organizationId, accountId: "bad", responsibilityCode: "secretary" }), ResponsibilityManagementError);
  await assert.rejects(assignOrganizationResponsibility(rpc, { organizationId, accountId, responsibilityCode: "president" as "secretary" }), /Unsupported application responsibility/);
  assert.equal(rpc.calls.length, 0);
});

test("rejects malformed assignment identifiers returned by the nomination RPC", async () => {
  const rpc = client({ data: "not-a-uuid", error: null });
  await assert.rejects(assignOrganizationResponsibility(rpc, { organizationId, accountId, responsibilityCode: "treasurer" }), /valid assignment identifier/);
});

test("closes a responsibility with a trimmed, mandatory reason", async () => {
  const rpc = client({ data: null, error: null });
  await endOrganizationResponsibility(rpc, { organizationId, assignmentId, reason: "  Remplacement décidé par le Président  " });
  assert.deepEqual(rpc.calls, [{
    name: "end_organization_application_responsibility",
    args: { p_organization_id: organizationId, p_assignment_id: assignmentId, p_reason: "Remplacement décidé par le Président" },
  }]);
});

test("rejects invalid revocation identifiers and reasons before RPC", async () => {
  const rpc = client({ data: null, error: null });
  await assert.rejects(endOrganizationResponsibility(rpc, { organizationId: "bad", assignmentId, reason: "Motif valable" }), ResponsibilityManagementError);
  await assert.rejects(endOrganizationResponsibility(rpc, { organizationId, assignmentId: "bad", reason: "Motif valable" }), ResponsibilityManagementError);
  await assert.rejects(endOrganizationResponsibility(rpc, { organizationId, assignmentId, reason: "  " }), /3 to 500 characters/);
  await assert.rejects(endOrganizationResponsibility(rpc, { organizationId, assignmentId, reason: "x".repeat(501) }), /3 to 500 characters/);
  assert.equal(rpc.calls.length, 0);
});

test("preserves authorization and continuity errors from the revocation RPC", async () => {
  const rpc = client({ data: null, error: { message: "A verified organization must retain two distinct active managers", code: "23514" } });
  await assert.rejects(endOrganizationResponsibility(rpc, { organizationId, assignmentId, reason: "Fin de mission" }),
    (error: unknown) => error instanceof ResponsibilityManagementError && error.code === "23514" && error.message.includes("two distinct active managers"));
});
