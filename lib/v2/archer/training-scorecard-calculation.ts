import type { ActivityCourseSnapshot } from "@/lib/models";
import {
  calculateActivityScorecard,
  type ActivityScorecardMark,
} from "@/lib/v2/shared/activity-scorecard-calculation";
import type { TrainingScoreSummary } from "@/lib/data/training-score-calculation";

export type ArcherTrainingScorecardMark = ActivityScorecardMark;

/** Compatibility adapter for the private Archer training workflow. */
export function calculateArcherTrainingScorecard(input: {
  sessionId: string;
  snapshot: ActivityCourseSnapshot;
  shootingFormatId: string;
  scoringCategoryId?: string;
  marks: readonly ArcherTrainingScorecardMark[];
  validatedTargetCount?: number;
}): TrainingScoreSummary {
  if (!input.sessionId.trim()) throw new Error("Une séance personnelle est obligatoire.");
  return calculateActivityScorecard({
    scoreSheetId: input.sessionId,
    snapshot: input.snapshot,
    shootingFormatId: input.shootingFormatId,
    scoringCategoryId: input.scoringCategoryId,
    marks: input.marks,
    validatedTargetCount: input.validatedTargetCount,
  });
}
