import type { ActivityCourseSnapshot, ShotRecord } from "@/lib/models";
import { calculateTrainingScoreSummary, type TrainingScoreSummary } from "@/lib/data/training-score-calculation";

/** An arrow impact detached from any particular activity owner or workflow. */
export type ActivityScorecardMark = {
  id: string;
  targetId: string;
  targetComponentId?: string;
  targetPositionId?: string;
  shotNumber: number;
  result: "hit" | "miss" | "not_shot";
  hitZoneId?: string;
  isSpot?: boolean;
  createdAt: string;
};

/**
 * Calculates a score sheet from an immutable course snapshot.
 * Ownership, permissions and persistence are deliberately left to the
 * activity-specific workflow; the scoring rules remain shared.
 */
export function calculateActivityScorecard(input: {
  scoreSheetId: string;
  snapshot: ActivityCourseSnapshot;
  shootingFormatId: string;
  scoringCategoryId?: string;
  marks: readonly ActivityScorecardMark[];
  validatedTargetCount?: number;
}): TrainingScoreSummary {
  if (!input.scoreSheetId.trim()) throw new Error("Une fiche de score est obligatoire.");
  const shots: ShotRecord[] = input.marks.map((mark) => ({
    id: mark.id,
    scoreSheetId: input.scoreSheetId,
    targetId: mark.targetId,
    targetComponentId: mark.targetComponentId,
    targetPositionId: mark.targetPositionId,
    shotNumber: mark.shotNumber,
    result: mark.result,
    hitZoneId: mark.hitZoneId,
    isSpot: mark.isSpot ?? false,
    createdAt: mark.createdAt,
  }));
  return calculateTrainingScoreSummary(
    input.snapshot,
    input.shootingFormatId,
    input.scoringCategoryId,
    shots,
    input.validatedTargetCount,
  );
}
