/**
 * Typed application boundary for the organization board-change RPCs.
 * Reporter identity is derived by PostgreSQL from auth.uid(). Statutory
 * composition snapshots use the versioned domain model, not app permissions.
 */
import {
  validateStatutoryBoardComposition,
  type StatutoryBoardComposition,
} from "./statutory-board";

export type BoardChangeReporterRole =
  | "president"
  | "secretary"
  | "secretary_adjunct"
  | "treasurer"
  | "treasurer_adjunct";

export type BoardCompositionSnapshot = StatutoryBoardComposition;

export interface BoardChangeRpcError {
  message: string;
  code?: string;
}

export interface BoardChangeRpcResult {
  data: unknown;
  error: BoardChangeRpcError | null;
}

export interface BoardChangeRpcClient {
  rpc(
    functionName: string,
    args: Record<string, unknown>,
  ): PromiseLike<BoardChangeRpcResult>;
}

export class BoardChangeServiceError extends Error {
  readonly code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = "BoardChangeServiceError";
    this.code = code;
  }
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_SNAPSHOT_BYTES = 16_384;

function requireUuid(value: string, field: string): void {
  if (!UUID_PATTERN.test(value)) {
    throw new BoardChangeServiceError(`${field} must be a valid UUID`);
  }
}

function validateSnapshot(snapshot: unknown): BoardCompositionSnapshot {
  try {
    validateStatutoryBoardComposition(snapshot);
  } catch (error) {
    throw new BoardChangeServiceError(
      error instanceof Error ? error.message : "The statutory board composition is invalid",
    );
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(snapshot);
  } catch {
    throw new BoardChangeServiceError(
      "The statutory board composition must contain only JSON-serializable values",
    );
  }

  if (new TextEncoder().encode(serialized).byteLength > MAX_SNAPSHOT_BYTES) {
    throw new BoardChangeServiceError(
      "The statutory board composition exceeds the 16 KiB limit",
    );
  }

  return JSON.parse(serialized) as BoardCompositionSnapshot;
}

async function invokeUuidRpc(
  client: BoardChangeRpcClient,
  functionName: string,
  args: Record<string, unknown>,
): Promise<string> {
  const result = await client.rpc(functionName, args);
  if (result.error) {
    throw new BoardChangeServiceError(
      result.error.message,
      result.error.code,
    );
  }
  if (typeof result.data !== "string" || !UUID_PATTERN.test(result.data)) {
    throw new BoardChangeServiceError(
      `The ${functionName} RPC did not return a valid UUID`,
    );
  }
  return result.data;
}

export async function openOrganizationBoardChangeCycle(
  client: BoardChangeRpcClient,
  organizationId: string,
): Promise<string> {
  requireUuid(organizationId, "organizationId");
  return invokeUuidRpc(
    client,
    "open_organization_board_change_cycle",
    { p_organization_id: organizationId },
  );
}

export interface SubmitBoardChangeReportInput {
  cycleId: string;
  reporterRole: BoardChangeReporterRole;
  newPresidentAccountId: string;
  boardComposition: BoardCompositionSnapshot;
}

export async function submitOrganizationBoardChangeReport(
  client: BoardChangeRpcClient,
  input: SubmitBoardChangeReportInput,
): Promise<string> {
  requireUuid(input.cycleId, "cycleId");
  requireUuid(input.newPresidentAccountId, "newPresidentAccountId");

  if (
    ![
      "president",
      "secretary",
      "secretary_adjunct",
      "treasurer",
      "treasurer_adjunct",
    ].includes(input.reporterRole)
  ) {
    throw new BoardChangeServiceError("Unsupported board-change reporter role");
  }

  const boardComposition = validateSnapshot(input.boardComposition);
  return invokeUuidRpc(
    client,
    "submit_organization_board_change_report",
    {
      p_cycle_id: input.cycleId,
      p_reporter_role: input.reporterRole,
      p_new_president_account_id: input.newPresidentAccountId,
      p_board_composition: boardComposition,
    },
  );
}

export interface BoardChangeOwnReport {
  reporter_role: BoardChangeReporterRole;
  new_president_account_id: string;
  board_composition: BoardCompositionSnapshot;
  received_at: string;
}

export interface OrganizationBoardChangeCycleView {
  id: string;
  status: "awaiting_confirmation" | "confirmed" | "divergent";
  opened_at: string;
  required_reporter_role: BoardChangeReporterRole | null;
  can_submit: boolean;
  own_report: BoardChangeOwnReport | null;
  current_statutory_composition: BoardCompositionSnapshot;
  eligible_members: string[];
  confirmed_at: string | null;
  confirmed_president_account_id: string | null;
  confirmed_board_composition: BoardCompositionSnapshot | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export async function getOrganizationBoardChangeCycle(
  client: BoardChangeRpcClient,
  organizationId: string,
): Promise<OrganizationBoardChangeCycleView | null> {
  requireUuid(organizationId, "organizationId");
  const result = await client.rpc(
    "get_organization_board_change_cycle",
    { p_organization_id: organizationId },
  );

  if (result.error) {
    throw new BoardChangeServiceError(result.error.message, result.error.code);
  }
  if (result.data === null) return null;
  if (!isRecord(result.data)) {
    throw new BoardChangeServiceError("The board-change read RPC returned an invalid payload");
  }

  const value = result.data;
  const validStatuses = ["awaiting_confirmation", "confirmed", "divergent"];
  const validRoles = ["president", "secretary", "secretary_adjunct", "treasurer", "treasurer_adjunct"];
  const status = value.status;
  const role = value.required_reporter_role;
  const ownReport = value.own_report;
  const confirmedComposition = value.confirmed_board_composition;
  const currentComposition = value.current_statutory_composition;
  const eligibleMembers = value.eligible_members;

  if (
    typeof value.id !== "string" ||
    !UUID_PATTERN.test(value.id) ||
    typeof status !== "string" ||
    !validStatuses.includes(status) ||
    typeof value.opened_at !== "string" ||
    typeof value.can_submit !== "boolean" ||
    !(role === null || (typeof role === "string" && validRoles.includes(role))) ||
    !(ownReport === null || isRecord(ownReport)) ||
    !isRecord(currentComposition) ||
    !Array.isArray(eligibleMembers) ||
    !eligibleMembers.every((member) => typeof member === "string" && UUID_PATTERN.test(member)) ||
    new Set(eligibleMembers).size !== eligibleMembers.length ||
    !(confirmedComposition === null || isRecord(confirmedComposition)) ||
    !(value.confirmed_at === null || typeof value.confirmed_at === "string") ||
    !(value.confirmed_president_account_id === null ||
      (typeof value.confirmed_president_account_id === "string" &&
        UUID_PATTERN.test(value.confirmed_president_account_id)))
  ) {
    throw new BoardChangeServiceError("The board-change read RPC returned an invalid payload");
  }

  let parsedOwnReport: BoardChangeOwnReport | null = null;
  if (ownReport !== null) {
    if (
      typeof ownReport.reporter_role !== "string" ||
      !validRoles.includes(ownReport.reporter_role) ||
      typeof ownReport.new_president_account_id !== "string" ||
      !UUID_PATTERN.test(ownReport.new_president_account_id) ||
      !isRecord(ownReport.board_composition) ||
      typeof ownReport.received_at !== "string"
    ) {
      throw new BoardChangeServiceError("The board-change read RPC returned an invalid own report");
    }
    parsedOwnReport = {
      ...(ownReport as unknown as BoardChangeOwnReport),
      board_composition: validateSnapshot(ownReport.board_composition),
    };
  }

  return {
    id: value.id,
    status: status as OrganizationBoardChangeCycleView["status"],
    opened_at: value.opened_at,
    required_reporter_role: role as BoardChangeReporterRole | null,
    can_submit: value.can_submit,
    own_report: parsedOwnReport,
    current_statutory_composition: validateSnapshot(currentComposition),
    eligible_members: eligibleMembers as string[],
    confirmed_at: value.confirmed_at as string | null,
    confirmed_president_account_id: value.confirmed_president_account_id as string | null,
    confirmed_board_composition: confirmedComposition === null
      ? null
      : validateSnapshot(confirmedComposition),
  };
}
