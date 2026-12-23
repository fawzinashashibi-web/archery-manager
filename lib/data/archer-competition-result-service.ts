import type { Activity, ActivityCourseSnapshot, ArcherCompetitionRecordRemoval, OfficialScore } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";

export type ArcherCompetitionResult = {
  officialScore: OfficialScore;
  activityTitle: string;
  activityStartsAt: string;
  courseName: string;
};

/** Résultats officiels visibles dans le compte personnel de l'archer. */
export async function listCompetitionResultsForArcher(archerProfileId: string): Promise<ArcherCompetitionResult[]> {
  if (!archerProfileId.trim()) return [];
  return withAppTransaction(
    ["activities", "activityCourseSnapshots", "officialScores", "archerCompetitionRecordRemovals"],
    "readonly",
    async (tx) => {
      const [activities, snapshots, scores, removals] = await Promise.all([
        requestToPromise(tx.objectStore("activities").getAll()) as Promise<Activity[]>,
        requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
        requestToPromise(tx.objectStore("officialScores").index("archerProfileId").getAll(archerProfileId)) as Promise<OfficialScore[]>,
        requestToPromise(tx.objectStore("archerCompetitionRecordRemovals").index("archerProfileId").getAll(archerProfileId)) as Promise<ArcherCompetitionRecordRemoval[]>,
      ]);
      const removedIds = new Set(removals.map((item) => item.officialScoreId));
      const activityById = new Map(activities.map((item) => [item.id, item]));
      const snapshotById = new Map(snapshots.map((item) => [item.id, item]));
      return scores.flatMap((officialScore) => {
        if (officialScore.archerProfileId !== archerProfileId || removedIds.has(officialScore.id)) return [];
        const activity = activityById.get(officialScore.activityId);
        const snapshot = snapshotById.get(officialScore.courseSnapshotId);
        if (!activity || !["competition", "friendly_competition"].includes(activity.type) || !snapshot) return [];
        return [{
          officialScore,
          activityTitle: activity.title,
          activityStartsAt: activity.startsAt,
          courseName: snapshot.course.name,
        }];
      }).sort((a, b) => b.activityStartsAt.localeCompare(a.activityStartsAt));
    },
  );
}

/**
 * Retire le résultat et les feuilles sources de la seule vue personnelle de
 * l'archer. Le résultat officiel, les feuilles originales, les tirs et les
 * traces de réception restent intacts dans les données de l'organisateur.
 */
export async function deleteCompetitionResultForArcher(archerProfileId: string, officialScoreId: string): Promise<void> {
  if (!archerProfileId.trim() || !officialScoreId.trim()) throw new Error("L'archer et le résultat sont obligatoires.");
  return withAppTransaction(
    ["activities", "officialScores", "archerCompetitionRecordRemovals"],
    "readwrite",
    async (tx) => {
      const official = await requestToPromise(tx.objectStore("officialScores").get(officialScoreId)) as OfficialScore | undefined;
      if (!official) return;
      if (official.archerProfileId !== archerProfileId) throw new Error("Ce résultat n'appartient pas à cet archer.");
      const activity = await requestToPromise(tx.objectStore("activities").get(official.activityId)) as Activity | undefined;
      if (!activity || !["competition", "friendly_competition"].includes(activity.type)) {
        throw new Error("Ce résultat n'est pas rattaché à une compétition.");
      }
      const id = `${archerProfileId}::${officialScoreId}`;
      const store = tx.objectStore("archerCompetitionRecordRemovals");
      const existing = await requestToPromise(store.get(id)) as ArcherCompetitionRecordRemoval | undefined;
      if (existing) return;
      await requestToPromise(store.add({
        id,
        archerProfileId,
        officialScoreId,
        activityId: official.activityId,
        sourceScoreSheetIds: [...official.sourceScoreSheetIds],
        removedAt: new Date().toISOString(),
      } satisfies ArcherCompetitionRecordRemoval));
    },
  );
}
