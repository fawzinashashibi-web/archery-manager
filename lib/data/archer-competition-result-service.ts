import type { Activity, ActivityCourseSnapshot, ArcherCompetitionRecordRemoval, OfficialScore, ScoreSheet } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";

export type ArcherCompetitionResult = {
  officialScore: OfficialScore;
  activityTitle: string;
  activityStartsAt: string;
  courseName: string;
  sourceSheets: ScoreSheet[];
};

/** Résultats officiels visibles dans le compte personnel de l'archer. */
export async function listCompetitionResultsForArcher(archerProfileId: string): Promise<ArcherCompetitionResult[]> {
  if (!archerProfileId.trim()) return [];
  return withAppTransaction(
    ["activities", "activityCourseSnapshots", "officialScores", "archerCompetitionRecordRemovals", "scoreSheets"],
    "readonly",
    async (tx) => {
      const [activities, snapshots, scores, removals, sheets] = await Promise.all([
        requestToPromise(tx.objectStore("activities").getAll()) as Promise<Activity[]>,
        requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
        requestToPromise(tx.objectStore("officialScores").index("archerProfileId").getAll(archerProfileId)) as Promise<OfficialScore[]>,
        requestToPromise(tx.objectStore("archerCompetitionRecordRemovals").index("archerProfileId").getAll(archerProfileId)) as Promise<ArcherCompetitionRecordRemoval[]>,
        requestToPromise(tx.objectStore("scoreSheets").index("archerProfileId").getAll(archerProfileId)) as Promise<ScoreSheet[]>,
      ]);
      const removalByScoreId = new Map(removals.map((item) => [item.officialScoreId, item]));
      const removedResultIds = new Set(removals.filter((item) => item.resultRemovedAt).map((item) => item.officialScoreId));
      const activityById = new Map(activities.map((item) => [item.id, item]));
      const snapshotById = new Map(snapshots.map((item) => [item.id, item]));
      return scores.flatMap((officialScore) => {
        if (officialScore.archerProfileId !== archerProfileId || removedResultIds.has(officialScore.id)) return [];
        const activity = activityById.get(officialScore.activityId);
        const snapshot = snapshotById.get(officialScore.courseSnapshotId);
        if (!activity || !["competition", "friendly_competition"].includes(activity.type) || !snapshot) return [];
        const removal = removalByScoreId.get(officialScore.id);
        const removedSheetIds = new Set(removal?.removedSourceScoreSheetIds ?? []);
        return [{
          officialScore,
          activityTitle: activity.title,
          activityStartsAt: activity.startsAt,
          courseName: snapshot.course.name,
          sourceSheets: sheets.filter((sheet) => officialScore.sourceScoreSheetIds.includes(sheet.id) && !removedSheetIds.has(sheet.id)),
        }];
      }).sort((a, b) => b.activityStartsAt.localeCompare(a.activityStartsAt));
    },
  );
}

/** Retire une feuille de marque uniquement de la vue personnelle de l'archer. */
export async function deleteCompetitionScoreSheetForArcher(archerProfileId: string, scoreSheetId: string): Promise<void> {
  if (!archerProfileId.trim() || !scoreSheetId.trim()) throw new Error("L'archer et la feuille sont obligatoires.");
  return withAppTransaction(
    ["activities", "officialScores", "scoreSheets", "archerCompetitionRecordRemovals"],
    "readwrite",
    async (tx) => {
      const sheet = await requestToPromise(tx.objectStore("scoreSheets").get(scoreSheetId)) as ScoreSheet | undefined;
      if (!sheet || sheet.archerProfileId !== archerProfileId) throw new Error("Cette feuille n'appartient pas à cet archer.");
      const officialScores = await requestToPromise(tx.objectStore("officialScores").index("archerProfileId").getAll(archerProfileId)) as OfficialScore[];
      const official = officialScores.find((item) => item.sourceScoreSheetIds.includes(scoreSheetId));
      if (!official) throw new Error("Cette feuille n'est pas rattachée à un résultat officiel de compétition de cet archer.");
      const activity = await requestToPromise(tx.objectStore("activities").get(official.activityId)) as Activity | undefined;
      if (!activity || !["competition", "friendly_competition"].includes(activity.type)) {
        throw new Error("Cette feuille n'est pas rattachée à une compétition.");
      }
      const id = `${archerProfileId}::${official.id}`;
      const store = tx.objectStore("archerCompetitionRecordRemovals");
      const existing = await requestToPromise(store.get(id)) as ArcherCompetitionRecordRemoval | undefined;
      const removal: ArcherCompetitionRecordRemoval = {
        id,
        archerProfileId,
        officialScoreId: official.id,
        activityId: official.activityId,
        sourceScoreSheetIds: [...official.sourceScoreSheetIds],
        removedSourceScoreSheetIds: [...new Set([...(existing?.removedSourceScoreSheetIds ?? []), scoreSheetId])],
        ...(existing?.resultRemovedAt ? { resultRemovedAt: existing.resultRemovedAt } : {}),
        removedAt: new Date().toISOString(),
      };
      await requestToPromise(store.put(removal));
    },
  );
}

/**
 * Retire le résultat officiel et toutes ses feuilles sources de la seule vue
 * personnelle de l'archer. Les données originales de l'organisateur restent
 * intactes dans leurs magasins.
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
      await requestToPromise(store.put({
        id,
        archerProfileId,
        officialScoreId,
        activityId: official.activityId,
        sourceScoreSheetIds: [...official.sourceScoreSheetIds],
        removedSourceScoreSheetIds: existing?.removedSourceScoreSheetIds ?? [],
        resultRemovedAt: existing?.resultRemovedAt ?? new Date().toISOString(),
        removedAt: new Date().toISOString(),
      } satisfies ArcherCompetitionRecordRemoval));
    },
  );
}
