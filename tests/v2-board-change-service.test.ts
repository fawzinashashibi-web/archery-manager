import assert from "node:assert/strict";
import test from "node:test";
import {
  BoardChangeServiceError,
  openOrganizationBoardChangeCycle,
  getOrganizationBoardChangeCycle,
  submitOrganizationBoardChangeReport,
  type BoardChangeRpcClient,
  type BoardChangeRpcResult,
} from "../lib/v2/organizations/board-change-service";

const organizationId = "20000000-0000-4000-8000-000000000001";
const cycleId = "30000000-0000-4000-8000-000000000001";
const presidentId = "10000000-0000-4000-8000-000000000001";
const reportId = "40000000-0000-4000-8000-000000000001";

function fakeClient(
  response: BoardChangeRpcResult = { data: reportId, error: null },
): BoardChangeRpcClient & { calls: Array<{ name: string; args: Record<string, unknown> }> } {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  return {
    calls,
    rpc: async (name, args) => {
      calls.push({ name, args });
      return response;
    },
  };
}

test("opens a board-change cycle through the narrow authenticated RPC", async () => {
  const client = fakeClient({ data: cycleId, error: null });
  const result = await openOrganizationBoardChangeCycle(client, organizationId);

  assert.equal(result, cycleId);
  assert.deepEqual(client.calls, [{
    name: "open_organization_board_change_cycle",
    args: { p_organization_id: organizationId },
  }]);
});

test("does not allow callers to provide a reporter account identity", async () => {
  const client = fakeClient();
  await submitOrganizationBoardChangeReport(client, {
    cycleId,
    reporterRole: "president",
    newPresidentAccountId: presidentId,
    boardComposition: { board: [{ role: "president", accountId: presidentId }] },
  });

  assert.deepEqual(client.calls[0], {
    name: "submit_organization_board_change_report",
    args: {
      p_cycle_id: cycleId,
      p_reporter_role: "president",
      p_new_president_account_id: presidentId,
      p_board_composition: {
        board: [{ role: "president", accountId: presidentId }],
      },
    },
  });
  assert.equal("p_reporter_account_id" in client.calls[0].args, false);
});

test("keeps the board composition schema generic and accepts a non-empty JSON object", async () => {
  const client = fakeClient();
  const snapshot = {
    composition: {
      "mandat-libre-1": { titulaire: presidentId, metadata: ["member", "elected"] },
    },
  };

  await submitOrganizationBoardChangeReport(client, {
    cycleId,
    reporterRole: "secretary_adjunct",
    newPresidentAccountId: presidentId,
    boardComposition: snapshot,
  });

  assert.deepEqual(client.calls[0].args.p_board_composition, snapshot);
});

test("rejects malformed identifiers before calling the database", async () => {
  const client = fakeClient();

  await assert.rejects(
    openOrganizationBoardChangeCycle(client, "not-a-uuid"),
    BoardChangeServiceError,
  );
  await assert.rejects(
    submitOrganizationBoardChangeReport(client, {
      cycleId: "bad-cycle",
      reporterRole: "president",
      newPresidentAccountId: presidentId,
      boardComposition: { composition: "valid" },
    }),
    BoardChangeServiceError,
  );
  assert.equal(client.calls.length, 0);
});

test("rejects empty or oversized composition snapshots before calling the database", async () => {
  const client = fakeClient();
  const base = {
    cycleId,
    reporterRole: "president" as const,
    newPresidentAccountId: presidentId,
  };

  await assert.rejects(
    submitOrganizationBoardChangeReport(client, {
      ...base,
      boardComposition: {},
    }),
    /non-empty JSON object/,
  );
  await assert.rejects(
    submitOrganizationBoardChangeReport(client, {
      ...base,
      boardComposition: { text: "x".repeat(17_000) },
    }),
    /16 KiB limit/,
  );
  assert.equal(client.calls.length, 0);
});

test("surfaces database authorization and governance errors without masking them", async () => {
  const client = fakeClient({
    data: null,
    error: { message: "The independent second report must come from the active Secretary", code: "23514" },
  });

  await assert.rejects(
    submitOrganizationBoardChangeReport(client, {
      cycleId,
      reporterRole: "treasurer",
      newPresidentAccountId: presidentId,
      boardComposition: { composition: "valid" },
    }),
    (error: unknown) =>
      error instanceof BoardChangeServiceError &&
      error.code === "23514" &&
      error.message.includes("active Secretary"),
  );
});

test("reads the participant-scoped cycle through its dedicated RPC", async () => {
  const view = {
    id: cycleId,
    status: "awaiting_confirmation",
    opened_at: "2026-12-25T10:00:00.000Z",
    required_reporter_role: "secretary_adjunct",
    can_submit: true,
    own_report: null,
    confirmed_at: null,
    confirmed_president_account_id: null,
    confirmed_board_composition: null,
  };
  const client = fakeClient({ data: view, error: null });

  const result = await getOrganizationBoardChangeCycle(client, organizationId);

  assert.deepEqual(result, view);
  assert.deepEqual(client.calls, [{
    name: "get_organization_board_change_cycle",
    args: { p_organization_id: organizationId },
  }]);
});

test("returns null when the organization has no board-change cycle", async () => {
  const client = fakeClient({ data: null, error: null });
  assert.equal(await getOrganizationBoardChangeCycle(client, organizationId), null);
});

test("rejects malformed or privacy-incompatible read payloads", async () => {
  const malformed = fakeClient({
    data: {
      id: cycleId,
      status: "awaiting_confirmation",
      opened_at: "2026-12-25T10:00:00.000Z",
      required_reporter_role: "secretary_adjunct",
      can_submit: true,
      own_report: null,
      confirmed_at: null,
      confirmed_president_account_id: null,
      confirmed_board_composition: null,
      reports: [{ reporter_role: "president", board_composition: { private: true } }],
    },
    error: null,
  });

  const result = await getOrganizationBoardChangeCycle(malformed, organizationId);
  assert.equal(result?.own_report, null);
  assert.equal("reports" in (result as unknown as Record<string, unknown>), false);

  const invalid = fakeClient({ data: { id: cycleId, status: "unknown" }, error: null });
  await assert.rejects(
    getOrganizationBoardChangeCycle(invalid, organizationId),
    /invalid payload/,
  );
});
