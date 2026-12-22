import type { Activity, ActivityCourseSnapshot, ScoreSheet } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";

/** Persists the marker's explicit visual check. An empty target is validatable and scores zero. */
export async function setScoreSheetTargetValidated(
  scoreSheetId: string,
  targetId: string,
  validated: boolean,
): Promise<ScoreSheet> {
  return withAppTransaction(
    ["activities", "scoreSheets", "activityCourseSnapshots"],
    "readwrite",
    async (tx) => {
      const sheets = tx.objectStore("scoreSheets");
      const sheet = await requestToPromise(sheets.get(scoreSheetId)) as ScoreSheet | undefined;
      if (!sheet) throw new Error("Feuille de saisie introuvable.");
      const activity = await requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as Activity | undefined;
      if (!activity || activity.scoringEnabled === false) throw new Error("La validation des cibles est désactivée pour cette activité.");
      const editableTraining = ["individual_training", "collective_training", "open_training"].includes(activity.type)
        && sheet.markingRole === "single";
      if (sheet.status !== "in_progress" && sheet.status !== "incomplete"
        && !(editableTraining && sheet.status === "completed")) {
        throw new Error("Cette feuille ne peut plus être modifiée.");
      }
      if (!sheet.courseSnapshotId) throw new Error("L'instantané du parcours est absent.");
      const snapshot = await requestToPromise(
        tx.objectStore("activityCourseSnapshots").get(sheet.courseSnapshotId),
      ) as ActivityCourseSnapshot | undefined;
      if (!snapshot || snapshot.activityId !== sheet.activityId || snapshot.courseId !== sheet.courseId
        || !snapshot.targets.some((item) => item.target.id === targetId)) {
        throw new Error("La cible n'existe pas dans l'instantané du parcours de cette feuille.");
      }
      const current = new Set(sheet.validatedTargetIds ?? []);
      if (validated) current.add(targetId);
      else current.delete(targetId);
      const updated: ScoreSheet = {
        ...sheet,
        validatedTargetIds: [...current],
        updatedAt: new Date().toISOString(),
      };
      await requestToPromise(sheets.put(updated));
      return updated;
    },
  );
}
