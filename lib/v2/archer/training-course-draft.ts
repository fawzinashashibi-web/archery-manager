import { buildActivityCourseSnapshot, type ActivityCourseDraft } from "@/lib/v2/shared/activity-course-draft";
import type { ActivityCourseSnapshot } from "@/lib/models";

export {
  buildActivityCourseSnapshot,
  getTrainingPresetScoringZones,
  createTrainingPresetRulesetSnapshot,
} from "@/lib/v2/shared/activity-course-draft";
export type {
  ActivityCourseDraft,
  TrainingCourseRulePreset,
  TrainingCourseRegulation,
  TrainingCourseComponentDraft,
  TrainingCourseTargetDraft,
} from "@/lib/v2/shared/activity-course-draft";

export type TrainingCourseDraft = Omit<ActivityCourseDraft, "activityId" | "activityDate"> & {
  sessionId: string;
  sessionDate: string;
};

/** Compatibility adapter for the existing Archer training workflow. */
export function buildTrainingCourseSnapshot(draft: TrainingCourseDraft): ActivityCourseSnapshot {
  const { sessionId, sessionDate, ...courseDraft } = draft;
  return buildActivityCourseSnapshot({
    ...courseDraft,
    activityId: sessionId,
    activityDate: sessionDate,
  });
}
