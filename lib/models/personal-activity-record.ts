import type { ActivityType } from "./activity";
import type { ActivityCourseSnapshot } from "./activity-course-snapshot";
import type { ActivityRulesetSnapshot } from "./activity-ruleset-snapshot";
import type { ScoreSheet } from "./score-sheet";
import type { ShotRecord } from "./shot-record";

/** Copie personnelle autonome d'une feuille d'entraînement validée. */
export type PersonalActivityRecord = {
  id: string;
  archerProfileId: string;
  sourceScoreSheetId: string;
  activityId: string;
  activityTitle: string;
  activityType: Extract<ActivityType, "individual_training" | "collective_training" | "open_training">;
  activityStartsAt: string;
  courseId: string;
  courseName: string;
  savedAt: string;
  scoreSheetSnapshot: ScoreSheet;
  courseSnapshot: ActivityCourseSnapshot;
  rulesetSnapshot: ActivityRulesetSnapshot;
  shots: ShotRecord[];
  scoreTotal: number;
  spotCount: number;
  targetsShot: number;
  arrowsShot: number;
  shootingFormatName?: string;
  shootingFormatCode?: string;
  scoringCategoryCode?: string;
  scoringCategoryName?: string;
};
