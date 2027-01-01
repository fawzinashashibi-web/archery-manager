import assert from "node:assert/strict";
import test from "node:test";
import { calculateTargetScore } from "../lib/data/target-score-calculation";
import type { ShotRecord } from "../lib/models";

const shot = (id: string, shotNumber: number, hitZoneId: string): ShotRecord => ({
  id,
  targetId: "target-1",
  scoreSheetId: "score-sheet-1",
  shotNumber,
  result: "hit",
  hitZoneId,
  createdAt: "2026-12-28T10:00:00.000Z",
});

test("first_hit skips a zero-point Miss and keeps the first scoring impact", () => {
  const lanes = [
    { lane: "component-1", shots: [shot("miss", 1, "miss-zone")] },
    { lane: "component-2", shots: [shot("wound", 1, "wound-zone")] },
    { lane: "component-3", shots: [shot("kill", 1, "kill-zone")] },
  ];
  const points = (_lane: string, mark: ShotRecord) => ({
    "miss-zone": 0,
    "wound-zone": 14,
    "kill-zone": 20,
  }[mark.hitZoneId ?? ""] ?? 0);

  assert.equal(calculateTargetScore("first_hit", lanes, points), 14);
});

test("first_hit returns zero when every recorded arrow is a zero-point miss", () => {
  const lanes = [{ lane: "component-1", shots: [shot("miss-1", 1, "miss-zone"), shot("miss-2", 2, "miss-zone")] }];
  assert.equal(calculateTargetScore("first_hit", lanes, () => 0), 0);
});

test("sum still includes all scoring arrows and does not change its semantics", () => {
  const lanes = [
    { lane: "component-1", shots: [shot("miss", 1, "miss-zone")] },
    { lane: "component-2", shots: [shot("wound", 1, "wound-zone")] },
  ];
  const points = (_lane: string, mark: ShotRecord) => mark.hitZoneId === "wound-zone" ? 14 : 0;
  assert.equal(calculateTargetScore("sum", lanes, points), 14);
});
