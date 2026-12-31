import assert from "node:assert/strict";
import test from "node:test";
import { calculateArcherTrainingScorecard } from "../lib/v2/archer/training-scorecard-calculation";
import type { ActivityCourseSnapshot } from "../lib/models";

const snapshot = {
  id: "snapshot-1",
  activityId: "activity-1",
  courseId: "course-1",
  capturedAt: "2026-12-26T10:00:00.000Z",
  createdAt: "2026-12-26T10:00:00.000Z",
  course: { id: "course-1", activityId: "activity-1", name: "Parcours test", order: 1 },
  rulesetSnapshot: {
    id: "rules-1",
    courseId: "course-1",
    rulesetId: "ruleset-1",
    rulesetName: "Règlement test",
    rulesetVersion: "1",
    capturedAt: "2026-12-26T10:00:00.000Z",
    createdAt: "2026-12-26T10:00:00.000Z",
    configuration: {
      categories: [{ id: "category-1", code: "OPEN", name: "Open" }],
      scoringRules: [
        { categoryId: "category-1", targetTypeId: "3d", targetZoneId: "kill", result: "hit" as const, points: 20 },
        { categoryId: "category-1", targetTypeId: "3d", targetZoneId: "wound", result: "hit" as const, points: 16 },
      ],
      targetZones: [
        { id: "kill", targetTypeId: "3d", code: "KILL", name: "Kill", order: 1 },
        { id: "wound", targetTypeId: "3d", code: "WOUND", name: "Wound", order: 2 },
      ],
      shootingFormats: [{
        id: "format-1", name: "Test", arrowsPerShootingUnit: 2,
        stopAfterScoringHit: false, scoreAggregation: "sum" as const,
        spotCounting: { enabled: true },
      }],
    },
  },
  targets: [{
    target: { id: "target-1", activityId: "activity-1", courseId: "course-1", number: "1", kind: "simple" as const, targetTypeId: "3d", createdAt: "2026-12-26T10:00:00.000Z" },
    components: [],
    positions: [],
    componentPositions: [],
    shootingConfigurations: [],
  }],
} as unknown as ActivityCourseSnapshot;

test("reuses V1 target scoring and sums target scores for a personal V2 session", () => {
  const result = calculateArcherTrainingScorecard({
    sessionId: "session-1",
    snapshot,
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
    marks: [
      { id: "shot-1", targetId: "target-1", shotNumber: 1, result: "hit", hitZoneId: "kill", createdAt: "2026-12-26T10:01:00.000Z" },
      { id: "shot-2", targetId: "target-1", shotNumber: 2, result: "hit", hitZoneId: "wound", createdAt: "2026-12-26T10:02:00.000Z" },
    ],
  });
  assert.deepEqual(result, { scoreTotal: 36, spotCount: 0, targetsShot: 1, arrowsShot: 2 });
});

test("does not award points for misses or arrows not shot", () => {
  const result = calculateArcherTrainingScorecard({
    sessionId: "session-1",
    snapshot,
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
    marks: [
      { id: "shot-1", targetId: "target-1", shotNumber: 1, result: "miss", createdAt: "2026-12-26T10:01:00.000Z" },
      { id: "shot-2", targetId: "target-1", shotNumber: 2, result: "not_shot", createdAt: "2026-12-26T10:02:00.000Z" },
    ],
  });
  assert.deepEqual(result, { scoreTotal: 0, spotCount: 0, targetsShot: 1, arrowsShot: 1 });
});

test("honors target-local spot counting and the per-component maximum", () => {
  const spotSnapshot = structuredClone(snapshot);
  const configuration = spotSnapshot.rulesetSnapshot!.configuration;
  configuration.targetZones.push({ id: "spot", targetTypeId: "3d", code: "SPOT", name: "Spot", order: 3, isSpot: true });
  const marks = [
    { id: "spot-1", targetId: "target-1", shotNumber: 1, result: "hit" as const, hitZoneId: "spot", isSpot: true, createdAt: "2026-12-26T10:01:00.000Z" },
    { id: "spot-2", targetId: "target-1", shotNumber: 2, result: "hit" as const, hitZoneId: "spot", isSpot: true, createdAt: "2026-12-26T10:02:00.000Z" },
  ];
  const capped = calculateArcherTrainingScorecard({
    sessionId: "session-1", snapshot: {
      ...spotSnapshot,
      targets: spotSnapshot.targets.map((target) => ({
        ...target,
        shootingConfigurations: [{
          configuration: {
            id: "spot-config-1", activityTargetId: "target-1", shootingFormatId: "format-1",
            spotCounting: { enabled: true, maxPerComponent: 1 }, createdAt: "2026-12-26T10:00:00.000Z",
          },
        }],
      })),
    },
    shootingFormatId: "format-1", scoringCategoryId: "category-1", marks,
  });
  assert.equal(capped.spotCount, 1);

  const disabled = calculateArcherTrainingScorecard({
    sessionId: "session-1", snapshot: {
      ...spotSnapshot,
      targets: spotSnapshot.targets.map((target) => ({
        ...target,
        shootingConfigurations: [{
          configuration: {
            id: "spot-config-2", activityTargetId: "target-1", shootingFormatId: "format-1",
            spotCounting: { enabled: false }, createdAt: "2026-12-26T10:00:00.000Z",
          },
        }],
      })),
    },
    shootingFormatId: "format-1", scoringCategoryId: "category-1", marks,
  });
  assert.equal(disabled.spotCount, 0);
});


test("uses a participant-specific validated target count for the score summary", () => {
  const twoTargetSnapshot = structuredClone(snapshot);
  twoTargetSnapshot.targets.push({
    target: { ...twoTargetSnapshot.targets[0].target, id: "target-2", number: "2" },
    components: [],
    positions: [],
    componentPositions: [],
    shootingConfigurations: [],
  });
  const result = calculateArcherTrainingScorecard({
    sessionId: "session-1",
    snapshot: twoTargetSnapshot,
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
    marks: [],
    validatedTargetCount: 1,
  });
  assert.deepEqual(result, { scoreTotal: 0, spotCount: 0, targetsShot: 1, arrowsShot: 0 });
});


test("shared activity scorecard calculation accepts the same frozen course and mark model", async () => {
  const { calculateActivityScorecard } = await import("../lib/v2/shared/activity-scorecard-calculation");
  const result = calculateActivityScorecard({
    scoreSheetId: "competition-or-training-sheet",
    snapshot,
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
    marks: [
      { id: "shared-shot-1", targetId: "target-1", shotNumber: 1, result: "hit", hitZoneId: "kill", createdAt: "2026-12-26T10:01:00.000Z" },
      { id: "shared-shot-2", targetId: "target-1", shotNumber: 2, result: "hit", hitZoneId: "wound", createdAt: "2026-12-26T10:02:00.000Z" },
    ],
  });
  assert.deepEqual(result, { scoreTotal: 36, spotCount: 0, targetsShot: 1, arrowsShot: 2 });
});


test("counts only arrows actually shot in Animal Round", () => {
  const animalSnapshot = structuredClone(snapshot);
  const animalFormat = animalSnapshot.rulesetSnapshot!.configuration.shootingFormats![0]!;
  animalFormat.arrowsPerShootingUnit = 3;
  animalFormat.stopAfterScoringHit = true;
  animalFormat.scoreAggregation = "first_hit";

  const firstArrowHit = calculateArcherTrainingScorecard({
    sessionId: "session-1",
    snapshot: animalSnapshot,
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
    marks: [
      { id: "animal-shot-1", targetId: "target-1", shotNumber: 1, result: "hit", hitZoneId: "kill", createdAt: "2026-12-29T10:01:00.000Z" },
    ],
  });
  assert.equal(firstArrowHit.arrowsShot, 1);

  const thirdArrowHit = calculateArcherTrainingScorecard({
    sessionId: "session-1",
    snapshot: animalSnapshot,
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
    marks: [
      { id: "animal-shot-1", targetId: "target-1", shotNumber: 1, result: "miss", createdAt: "2026-12-29T10:01:00.000Z" },
      { id: "animal-shot-2", targetId: "target-1", shotNumber: 2, result: "miss", createdAt: "2026-12-29T10:02:00.000Z" },
      { id: "animal-shot-3", targetId: "target-1", shotNumber: 3, result: "hit", hitZoneId: "kill", createdAt: "2026-12-29T10:03:00.000Z" },
    ],
  });
  assert.equal(thirdArrowHit.arrowsShot, 3);
});
