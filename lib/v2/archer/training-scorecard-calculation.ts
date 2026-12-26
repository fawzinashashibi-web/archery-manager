import type { ActivityCourseSnapshot, ShotRecord } from "@/lib/models";
import { calculateTrainingScoreSummary, type TrainingScoreSummary } from "@/lib/data/training-score-calculation";

export type ArcherTrainingScorecardMark = {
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
 * Adapts the private V2 scorecard to the exact V1 training scoring engine.
 * The score of a target is calculated from its frozen rules and arrow impacts;
 * the session total is the sum of those target scores.
 */
export function calculateArcherTrainingScorecard(input: {
  sessionId: string;
  snapshot: ActivityCourseSnapshot;
  shootingFormatId: string;
  scoringCategoryId?: string;
  marks: readonly ArcherTrainingScorecardMark[];
  validatedTargetCount?: number;
}): TrainingScoreSummary {
  if (!input.sessionId.trim()) throw new Error("Une séance personnelle est obligatoire.");
  const shots: ShotRecord[] = input.marks.map((mark) => ({
    id: mark.id,
    scoreSheetId: input.sessionId,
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
