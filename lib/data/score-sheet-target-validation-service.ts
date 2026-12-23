import type { Activity, ActivityCourse, ActivityCourseSnapshot, ScoreSheet, ShotRecord } from "@/lib/models";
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

/** Records an individual final target count when an archer leaves a collective Open peloton early. */
export async function setScoreSheetTargetCountValidated(
  scoreSheetId: string,
  targetCount: number,
): Promise<ScoreSheet> {
  if (!Number.isInteger(targetCount) || targetCount < 1) throw new Error("Le nombre de cibles doit être un entier positif.");
  return withAppTransaction(
    ["activities", "activityCourses", "scoreSheets", "activityCourseSnapshots", "shotRecords"],
    "readwrite",
    async (tx) => {
      const sheet = await requestToPromise(tx.objectStore("scoreSheets").get(scoreSheetId)) as ScoreSheet | undefined;
      if (!sheet) throw new Error("Feuille de saisie introuvable.");
      const [activity, course, snapshot, shots] = await Promise.all([
        requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as Promise<Activity | undefined>,
        requestToPromise(tx.objectStore("activityCourses").get(sheet.courseId)) as Promise<ActivityCourse | undefined>,
        sheet.courseSnapshotId
          ? requestToPromise(tx.objectStore("activityCourseSnapshots").get(sheet.courseSnapshotId)) as Promise<ActivityCourseSnapshot | undefined>
          : Promise.resolve(undefined),
        requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(sheet.id)) as Promise<ShotRecord[]>,
      ]);
      if (!activity || !["individual_training", "collective_training"].includes(activity.type)
        || course?.activityId !== sheet.activityId || course.targetMode !== "open") {
        throw new Error("La validation individuelle du nombre de cibles concerne un parcours Open d'entraînement.");
      }
      if (activity.scoringEnabled === false || !["in_progress", "incomplete"].includes(sheet.status)) {
        throw new Error("Le nombre de cibles ne peut être validé que sur une feuille encore ouverte.");
      }
      if (!snapshot || snapshot.activityId !== sheet.activityId || snapshot.courseId !== sheet.courseId) {
        throw new Error("L'instantané du parcours est absent ou incohérent.");
      }
      const orderedTargets = snapshot.targets.slice().sort((a, b) =>
        a.target.number.localeCompare(b.target.number, undefined, { numeric: true }),
      );
      if (targetCount > orderedTargets.length) {
        throw new Error(`Le nombre de cibles ne peut pas dépasser les ${orderedTargets.length} cibles du parcours partagé.`);
      }
      const includedIds = new Set(orderedTargets.slice(0, targetCount).map((item) => item.target.id));
      if (shots.some((shot) => shot.targetId && !includedIds.has(shot.targetId))) {
        throw new Error("Cette feuille contient déjà une flèche sur une cible située au-delà du nombre indiqué.");
      }
      const updated: ScoreSheet = { ...sheet, validatedTargetCount: targetCount, updatedAt: new Date().toISOString() };
      await requestToPromise(tx.objectStore("scoreSheets").put(updated));
      return updated;
    },
  );
}
