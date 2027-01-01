import assert from "node:assert/strict";
import test from "node:test";
import {
  appointOrganizationAdjunct,
  endOrganizationAdjunctAppointment,
  getOrganizationAdjunctManagement,
  setOrganizationAdjunctActivation,
  AdjunctManagementError,
  type AdjunctRpcClient,
} from "../lib/v2/organizations/adjunct-management-service";

const organizationId = "62000000-0000-4000-8000-000000000001";
const titularId = "62000000-0000-4000-8000-000000000002";
const adjunctId = "62000000-0000-4000-8000-000000000003";
const assignmentId = "62000000-0000-4000-8000-000000000004";
const delegationId = "62000000-0000-4000-8000-000000000005";
const activationId = "62000000-0000-4000-8000-000000000006";

type RpcResponse = { data: unknown; error: { message: string; code?: string } | null };
function client(response: RpcResponse): AdjunctRpcClient & { calls: Array<{ name: string; args?: Record<string, unknown> }> } {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return { calls, rpc: async (name, args) => { calls.push({ name, args }); return response; } };
}

test("reads titular assignments, adjunct mission and temporary activation state", async () => {
  const rpc = client({ data: {
    organization_id: organizationId,
    display_name: "Club des Archers",
    assignments: [{
      assignment_id: assignmentId, office_code: "secretary", titular_account_id: titularId,
      titular_email: "secretary@example.test", assigned_on: "2026-12-01",
      can_appoint: false, can_manage_activation: true,
      delegation: {
        delegation_id: delegationId, adjunct_account_id: adjunctId, adjunct_email: "adjunct@example.test",
        assigned_on: "2026-12-02", task_label: "Suivi des adhésions",
        task_description: "Préparer les dossiers.", activation_id: activationId,
        activation_starts_at: "2026-12-20T09:00:00Z", can_end: true,
      },
    }],
    eligible_members: [],
    history: [{
      delegation_id: delegationId, office_code: "secretary", adjunct_email: "adjunct@example.test",
      assigned_on: "2026-12-02", status: "ended", ended_on: "2026-12-24",
      end_reason: "Retour du titulaire", task_label: "Suivi des adhésions",
      activation_events: [{ event_type: "activated", effective_at: "2026-12-20T09:00:00Z", reason: "Absence" }],
    }],
  }, error: null });
  assert.deepEqual(await getOrganizationAdjunctManagement(rpc, organizationId), {
    organizationId, displayName: "Club des Archers",
    assignments: [{
      assignmentId, officeCode: "secretary", titularAccountId: titularId,
      titularEmail: "secretary@example.test", assignedOn: "2026-12-01",
      canAppoint: false, canManageActivation: true,
      delegation: {
        delegationId, adjunctAccountId: adjunctId, adjunctEmail: "adjunct@example.test",
        assignedOn: "2026-12-02", taskLabel: "Suivi des adhésions",
        taskDescription: "Préparer les dossiers.", activationId,
        activationStartsAt: "2026-12-20T09:00:00Z", canEnd: true,
      },
    }],
    eligibleMembers: [],
    history: [{ delegationId, officeCode: "secretary", adjunctEmail: "adjunct@example.test", assignedOn: "2026-12-02", status: "ended", endedOn: "2026-12-24", endReason: "Retour du titulaire", taskLabel: "Suivi des adhésions", activationEvents: [{ eventType: "activated", effectiveAt: "2026-12-20T09:00:00Z", reason: "Absence" }] }],
  });
  assert.equal(rpc.calls[0].name, "get_organization_adjunct_management");
});

test("rejects malformed or cross-organization adjunct management data", async () => {
  const malformed = client({ data: {
    organization_id: organizationId, display_name: "Club",
    assignments: [{ assignment_id: "bad" }], eligible_members: [], history: [],
  }, error: null });
  await assert.rejects(getOrganizationAdjunctManagement(malformed, organizationId), AdjunctManagementError);
  const wrongOrg = client({ data: {
    organization_id: adjunctId, display_name: "Club", assignments: [], eligible_members: [], history: [],
  }, error: null });
  await assert.rejects(getOrganizationAdjunctManagement(wrongOrg, organizationId), /invalid data/);
});

test("appoints an adjunct with a trimmed mission and organization-scoped RPC arguments", async () => {
  const rpc = client({ data: delegationId, error: null });
  assert.equal(await appointOrganizationAdjunct(rpc, {
    organizationId, titularAssignmentId: assignmentId, adjunctAccountId: adjunctId,
    taskLabel: "  Suivi des adhésions ", taskDescription: " Préparer les dossiers ",
  }), delegationId);
  assert.deepEqual(rpc.calls, [{
    name: "appoint_organization_adjunct",
    args: {
      p_organization_id: organizationId, p_titular_assignment_id: assignmentId,
      p_adjunct_account_id: adjunctId, p_task_label: "Suivi des adhésions",
      p_task_description: "Préparer les dossiers",
    },
  }]);
});

test("rejects invalid appointment inputs before RPC", async () => {
  const rpc = client({ data: delegationId, error: null });
  await assert.rejects(appointOrganizationAdjunct(rpc, {
    organizationId: "bad", titularAssignmentId: assignmentId, adjunctAccountId: adjunctId, taskLabel: "Mission",
  }), AdjunctManagementError);
  await assert.rejects(appointOrganizationAdjunct(rpc, {
    organizationId, titularAssignmentId: assignmentId, adjunctAccountId: adjunctId, taskLabel: "x",
  }), /mission label/);
  await assert.rejects(appointOrganizationAdjunct(rpc, {
    organizationId, titularAssignmentId: assignmentId, adjunctAccountId: adjunctId,
    taskLabel: "Mission", taskDescription: "x".repeat(1001),
  }), /mission label/);
  assert.equal(rpc.calls.length, 0);
});

test("sets and ends temporary activation with mandatory trimmed reasons", async () => {
  const rpc = client({ data: null, error: null });
  await setOrganizationAdjunctActivation(rpc, {
    organizationId, delegationId, activate: true, reason: "  Absence du titulaire  ",
  });
  await setOrganizationAdjunctActivation(rpc, {
    organizationId, delegationId, activate: false, reason: " Retour du titulaire ",
  });
  await endOrganizationAdjunctAppointment(rpc, {
    organizationId, delegationId, reason: " Fin de mission ",
  });
  assert.deepEqual(rpc.calls, [
    { name: "set_organization_adjunct_activation", args: {
      p_organization_id: organizationId, p_delegation_id: delegationId,
      p_activate: true, p_reason: "Absence du titulaire",
    } },
    { name: "set_organization_adjunct_activation", args: {
      p_organization_id: organizationId, p_delegation_id: delegationId,
      p_activate: false, p_reason: "Retour du titulaire",
    } },
    { name: "end_organization_adjunct_appointment", args: {
      p_organization_id: organizationId, p_delegation_id: delegationId,
      p_reason: "Fin de mission",
    } },
  ]);
});

test("rejects malformed activation and end reasons before RPC", async () => {
  const rpc = client({ data: null, error: null });
  await assert.rejects(setOrganizationAdjunctActivation(rpc, {
    organizationId, delegationId: "bad", activate: true, reason: "Absence",
  }), AdjunctManagementError);
  await assert.rejects(setOrganizationAdjunctActivation(rpc, {
    organizationId, delegationId, activate: true, reason: " ",
  }), /3 to 500 characters/);
  await assert.rejects(endOrganizationAdjunctAppointment(rpc, {
    organizationId, delegationId, reason: "x".repeat(501),
  }), /3 to 500 characters/);
  assert.equal(rpc.calls.length, 0);
});

test("preserves database authorization and uniqueness errors", async () => {
  const rpc = client({ data: null, error: { message: "Only the active Secretary or Treasurer may appoint their own adjunct", code: "42501" } });
  await assert.rejects(
    appointOrganizationAdjunct(rpc, {
      organizationId, titularAssignmentId: assignmentId, adjunctAccountId: adjunctId, taskLabel: "Suivi",
    }),
    (error: unknown) => error instanceof AdjunctManagementError && error.code === "42501",
  );
});
