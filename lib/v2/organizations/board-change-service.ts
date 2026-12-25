/**
 * Typed application boundary for the organization board-change RPCs.
 *
 * Reporter identity is intentionally absent from the input: PostgreSQL derives
 * it from auth.uid() and validates the active office/adjunct assignment.
 * The board composition remains an opaque JSON snapshot until statutory
 * mandates are modelled separately.
 */

export type BoardChangeReporterRole =
  | "president"
  | "secretary"
  | "secretary_adjunct"
  | "treasurer"
  | "treasurer_adjunct";

export type BoardCompositionSnapshot = Record<string, unknown>;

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

function validateSnapshot(
  snapshot: BoardCompositionSnapshot,
): BoardCompositionSnapshot {
  if (
    snapshot === null ||
    typeof snapshot !== "object" ||
    Array.isArray(snapshot) ||
    Object.keys(snapshot).length === 0
  ) {
    throw new BoardChangeServiceError(
      "The board composition must be a non-empty JSON object",
    );
  }

  let serialized: string;
  try {
    serialized = JSON.stringify(snapshot);
  } catch {
    throw new BoardChangeServiceError(
      "The board composition must contain only JSON-serializable values",
    );
  }

  if (new TextEncoder().encode(serialized).byteLength > MAX_SNAPSHOT_BYTES) {
    throw new BoardChangeServiceError(
      "The board composition exceeds the 16 KiB limit",
    );
  }

  const parsed: unknown = JSON.parse(serialized);
  if (
    parsed === null ||
    typeof parsed !== "object" ||
    Array.isArray(parsed) ||
    Object.keys(parsed).length === 0
  ) {
    throw new BoardChangeServiceError(
      "The board composition must serialize to a non-empty JSON object",
    );
  }

  return parsed as BoardCompositionSnapshot;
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
