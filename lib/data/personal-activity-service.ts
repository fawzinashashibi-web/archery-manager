import type { Activity, ActivityCourseSnapshot, ActivityRulesetSnapshot, PersonalActivityRecord, ScoreSheet, ShotRecord } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";

/**
 * Génère un UUID compatible avec les navigateurs mobiles en HTTP local.
 */
function createCompatibleId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("Ce navigateur ne permet pas de générer un identifiant sécurisé. Ouvrez l'application dans un navigateur à jour.");
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** Enregistre une copie personnelle d'une feuille d'entraînement terminée. */
export async function saveTrainingScoreSheetToPersonalActivities(scoreSheetId: string): Promise<PersonalActivityRecord> {
  return withAppTransaction(
    ["activities", "activityParticipants", "scoreSheets", "activityCourseSnapshots", "activityRulesetSnapshots", "shotRecords", "personalActivityRecords"],
    "readwrite",
    async (tx) => {
      const records = tx.objectStore("personalActivityRecords");
      const sheet = await requestToPromise(tx.objectStore("scoreSheets").get(scoreSheetId)) as ScoreSheet | undefined;
      if (!sheet) throw new Error("La feuille de marque est introuvable.");
      if (!sheet.archerProfileId) throw new Error("Un visiteur sans fiche d'archer ne peut pas enregistrer de fiche dans Mes Activités.");
      if ((sheet.markingRole ?? "single") !== "single") throw new Error("Seule une feuille d'entraînement individuelle peut être enregistrée dans Mes Activités.");
      if (sheet.status !== "completed") throw new Error("La feuille doit être terminée et validée avant son enregistrement personnel.");
      const [activity, participant, courseSnapshot, rulesetSnapshot, sourceShots] = await Promise.all([
        requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as Promise<Activity | undefined>,
        requestToPromise(tx.objectStore("activityParticipants").get(sheet.activityParticipantId ?? "")) as Promise<import("@/lib/models").ActivityParticipant | undefined>,
        requestToPromise(tx.objectStore("activityCourseSnapshots").get(sheet.courseSnapshotId ?? "")) as Promise<ActivityCourseSnapshot | undefined>,
        requestToPromise(tx.objectStore("activityRulesetSnapshots").get(sheet.rulesetSnapshotId ?? "")) as Promise<ActivityRulesetSnapshot | undefined>,
        requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(scoreSheetId)) as Promise<ShotRecord[]>,
      ]);
      if (!activity || !participant || !courseSnapshot || !rulesetSnapshot) throw new Error("Les données historiques de l'activité, du participant ou du parcours sont incomplètes.");
      if (participant.activityId !== activity.id || participant.archerProfileId !== sheet.archerProfileId) {
        throw new Error("Le participant associé à la feuille ne correspond pas au profil de l'archer.");
      }
      if (!["individual_training", "collective_training", "open_training"].includes(activity.type)) throw new Error("Seules les feuilles d'entraînement peuvent être enregistrées dans Mes Activités.");
      if (courseSnapshot.activityId !== activity.id || courseSnapshot.courseId !== sheet.courseId || rulesetSnapshot.courseId !== sheet.courseId) {
        throw new Error("Les instantanés ne correspondent pas au parcours et à l'activité de la feuille.");
      }
      // Idempotency is checked only after validating the source sheet and its
      // participant ownership. Otherwise a caller who knows another sheet ID
      // could retrieve an existing personal copy without passing authorization.
      const existing = await requestToPromise(records.index("sourceScoreSheetId").get(scoreSheetId)) as PersonalActivityRecord | undefined;
      if (existing) {
        if (existing.archerProfileId !== sheet.archerProfileId || existing.sourceScoreSheetId !== sheet.id) {
          throw new Error("La copie personnelle existante ne correspond pas au propriétaire de la feuille source.");
        }
        return existing;
      }
      const personalSheetId = createCompatibleId();
      const personalSheet: ScoreSheet = { ...structuredClone(sheet), id: personalSheetId };
      const personalShots = sourceShots.map((shot) => ({ ...structuredClone(shot), id: createCompatibleId(), scoreSheetId: personalSheetId }));
      const shootingFormat = rulesetSnapshot.configuration.shootingFormats?.find((item) => item.id === sheet.shootingFormatId);
      const record: PersonalActivityRecord = {
        id: createCompatibleId(), archerProfileId: sheet.archerProfileId, sourceScoreSheetId: sheet.id,
        activityId: activity.id, activityTitle: activity.title,
        activityType: activity.type as PersonalActivityRecord["activityType"], activityStartsAt: activity.startsAt,
        courseId: sheet.courseId, courseName: courseSnapshot.course.name, savedAt: new Date().toISOString(),
        scoreSheetSnapshot: personalSheet, courseSnapshot: structuredClone(courseSnapshot),
        rulesetSnapshot: structuredClone(rulesetSnapshot), shots: personalShots,
        scoreTotal: sheet.scoreTotal ?? 0, spotCount: sheet.spotCount ?? 0,
        targetsShot: sheet.targetsShot ?? 0, arrowsShot: sheet.arrowsShot ?? 0,
        ...(shootingFormat ? { shootingFormatName: shootingFormat.name, shootingFormatCode: shootingFormat.code } : {}),
      };
      await requestToPromise(records.add(record));
      return record;
    },
  );
}

export async function getPersonalActivityRecordBySourceSheet(sourceScoreSheetId: string): Promise<PersonalActivityRecord | undefined> {
  return withAppTransaction(["personalActivityRecords"], "readonly", (tx) =>
    requestToPromise(tx.objectStore("personalActivityRecords").index("sourceScoreSheetId").get(sourceScoreSheetId)) as Promise<PersonalActivityRecord | undefined>);
}

export async function listPersonalActivityRecords(archerProfileId: string): Promise<PersonalActivityRecord[]> {
  return withAppTransaction(["personalActivityRecords"], "readonly", async (tx) => {
    const records = await requestToPromise(tx.objectStore("personalActivityRecords").index("archerProfileId").getAll(archerProfileId)) as PersonalActivityRecord[];
    return records.sort((a, b) => b.activityStartsAt.localeCompare(a.activityStartsAt) || b.savedAt.localeCompare(a.savedAt));
  });
}

/** Supprime uniquement la copie personnelle appartenant au profil demandé. */
export async function deletePersonalActivityRecord(archerProfileId: string, recordId: string): Promise<void> {
  return withAppTransaction(["personalActivityRecords"], "readwrite", async (tx) => {
    const store = tx.objectStore("personalActivityRecords");
    const record = await requestToPromise(store.get(recordId)) as PersonalActivityRecord | undefined;
    if (!record) return;
    if (record.archerProfileId !== archerProfileId) throw new Error("Cette fiche personnelle n'appartient pas à cet archer.");
    await requestToPromise(store.delete(recordId));
  });
}


export async function getPersonalActivityRecordById(archerProfileId: string, recordId: string): Promise<PersonalActivityRecord | undefined> {
  return withAppTransaction(["personalActivityRecords"], "readonly", async (tx) => {
    const record = await requestToPromise(tx.objectStore("personalActivityRecords").get(recordId)) as PersonalActivityRecord | undefined;
    return record?.archerProfileId === archerProfileId ? record : undefined;
  });
}
