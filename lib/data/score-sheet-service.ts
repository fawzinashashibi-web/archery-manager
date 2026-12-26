import type { Activity, ActivityCourse, ActivityCourseSnapshot, ActivityParticipant, ActivityRulesetSnapshot, CompetitionScoreCorrection, CompetitionScoreDispute, CompetitionScoreDisputeEvent, ManualPelotonScoreSheet, OfficialScore, PersonalActivityRecord, ScoreSheet, ScoreSheetMarkingRole, ScoreSheetReceipt, ScoreSheetReceiptResolution, ScoreWorkflowNotification, ShotRecord } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import type { AppStoreName } from "@/lib/data/database-schema";
import { getLocalCalendarDate } from "@/lib/models/activity-ruleset-snapshot";
import { calculateTrainingScoreSummary } from "@/lib/data/training-score-calculation";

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

export type CreateScoreSheetInput = {
  activityId: string;
  courseId: string;
  activityParticipantId: string;
  courseSnapshotId: string;
  rulesetSnapshotId: string;
  shootingFormatId: string;
  scoringCategoryId?: string;
  recordedByPersonId?: string;
  markerPersonId?: string;
  countermarkerPersonId?: string;
};

export type ScoreSummary = { scoreTotal: number; spotCount: number; targetsShot?: number; arrowsShot?: number };
export type SubmissionResult =
  | { status: "received" | "repeat" | "revision_received" | "pending_validation"; officialScore: OfficialScore }
  | { status: "divergent"; officialScore: OfficialScore; submitted: ScoreSummary };

function identityFor(participant: ActivityParticipant): NonNullable<ScoreSheet["archerIdentity"]> {
  const identity = participant.identitySnapshot ?? participant.visitorIdentity;
  if (!identity) throw new Error("Le participant ne possède pas d'identité historique exploitable.");
  return { firstName: identity.firstName, lastName: identity.lastName, birthDate: identity.birthDate };
}

function entryKey(input: CreateScoreSheetInput, role: ScoreSheetMarkingRole): string {
  return `${input.activityId}:${input.courseId}:${input.activityParticipantId}:${role}`;
}

type SnapshotValidationInput = Pick<CreateScoreSheetInput, "activityId" | "courseId" | "courseSnapshotId" | "rulesetSnapshotId" | "shootingFormatId" | "scoringCategoryId">;

function validateSnapshots(course: ActivityCourse, courseSnapshot: ActivityCourseSnapshot, rulesetSnapshot: ActivityRulesetSnapshot, input: SnapshotValidationInput): void {
  if (course.activityId !== input.activityId || course.id !== input.courseId) throw new Error("Le parcours n'appartient pas à cette activité.");
  if (courseSnapshot.courseId !== course.id || courseSnapshot.activityId !== input.activityId) throw new Error("L'instantané de parcours ne correspond pas à l'activité et au parcours.");
  if (rulesetSnapshot.courseId !== course.id) throw new Error("L'instantané de règlement ne correspond pas au parcours.");
  if (courseSnapshot.rulesetSnapshot?.id !== rulesetSnapshot.id) throw new Error("Les instantanés de parcours et de règlement ne correspondent pas.");
  const formatIds = new Set((rulesetSnapshot.configuration.shootingFormats ?? []).map((format) => format.id));
  const categoryIds = new Set((rulesetSnapshot.configuration.categories ?? []).map((category) => category.id));
  if (!formatIds.has(input.shootingFormatId)) throw new Error("Le format de tir n'existe pas dans l'instantané historique.");
  if (input.scoringCategoryId && !categoryIds.has(input.scoringCategoryId)) throw new Error("La catégorie n'existe pas dans l'instantané historique.");
}

function assertOfficialReferences(official: OfficialScore, sheet: ScoreSheet, counterpart?: ScoreSheet): void {
  if (official.activityId !== sheet.activityId || official.activityParticipantId !== sheet.activityParticipantId || official.courseId !== sheet.courseId || official.courseSnapshotId !== sheet.courseSnapshotId || official.rulesetSnapshotId !== sheet.rulesetSnapshotId || official.shootingFormatId !== sheet.shootingFormatId || official.scoringCategoryId !== sheet.scoringCategoryId || official.archerProfileId !== sheet.archerProfileId || JSON.stringify(official.archerIdentity) !== JSON.stringify(sheet.archerIdentity) || JSON.stringify(official.competitionRegistrationSnapshot ?? null) !== JSON.stringify(sheet.competitionRegistrationSnapshot ?? null)) throw new Error("La réception ne correspond pas aux références historiques du résultat officiel.");
  if (counterpart && (JSON.stringify(counterpart.competitionRegistrationSnapshot ?? null) !== JSON.stringify(sheet.competitionRegistrationSnapshot ?? null) || counterpart.activityId !== sheet.activityId || counterpart.activityParticipantId !== sheet.activityParticipantId || counterpart.courseId !== sheet.courseId || counterpart.courseSnapshotId !== sheet.courseSnapshotId || counterpart.rulesetSnapshotId !== sheet.rulesetSnapshotId || counterpart.shootingFormatId !== sheet.shootingFormatId || counterpart.scoringCategoryId !== sheet.scoringCategoryId || counterpart.archerProfileId !== sheet.archerProfileId || JSON.stringify(counterpart.archerIdentity) !== JSON.stringify(sheet.archerIdentity) || counterpart.counterpartScoreSheetId !== sheet.id || sheet.counterpartScoreSheetId !== counterpart.id || counterpart.markingRole === sheet.markingRole || !["marker", "countermarker"].includes(sheet.markingRole ?? "") || !["marker", "countermarker"].includes(counterpart.markingRole ?? ""))) throw new Error("Les deux fiches sources ne partagent pas les mêmes références historiques ou leurs rôles sont incohérents.");
  const expectedSourceIds = counterpart
    ? [sheet.revisionOfScoreSheetId ?? sheet.id, counterpart.revisionOfScoreSheetId ?? counterpart.id].sort()
    : [sheet.revisionOfScoreSheetId ?? sheet.id];
  if (official.sourceScoreSheetIds.slice().sort().join("|") !== expectedSourceIds.sort().join("|")) throw new Error("Les fiches sources ne correspondent pas au résultat officiel.");
}

export async function assertOfficialSourceSheets(tx: IDBTransaction, official: OfficialScore): Promise<void> {
  if (official.sourceMethod === "manual_paper") {
    const manual = official.sourceManualScoreSheetId ? await requestToPromise(tx.objectStore("manualPelotonScoreSheets").get(official.sourceManualScoreSheetId)) as ManualPelotonScoreSheet | undefined : undefined;
    const row = manual?.rows.find((item) => item.id === official.sourceManualRowId);
    if (!manual || !row || official.sourceScoreSheetIds.length !== 0 || manual.activityId !== official.activityId || manual.pelotonId !== official.pelotonId || manual.courseId !== official.courseId || manual.courseSnapshotId !== official.courseSnapshotId || manual.rulesetSnapshotId !== official.rulesetSnapshotId || manual.shootingFormatId !== official.shootingFormatId || manual.scoringCategoryId !== official.scoringCategoryId || row.activityParticipantId !== official.activityParticipantId || row.archerProfileId !== official.archerProfileId || JSON.stringify(row.archerIdentity) !== JSON.stringify(official.archerIdentity) || JSON.stringify(row.competitionRegistrationSnapshot ?? null) !== JSON.stringify(official.competitionRegistrationSnapshot ?? null) || manual.status !== "submitted" || !manual.marker.confirmedAt || !manual.countermarker.confirmedAt || !manual.marker.displayName.trim() || !manual.countermarker.displayName.trim() || !manual.operatorPersonId.trim()) throw new Error("La source manuelle du résultat officiel est absente ou incohérente.");
    return;
  }
  const sheets = tx.objectStore("scoreSheets");
  const source = await Promise.all(official.sourceScoreSheetIds.map((id) => requestToPromise(sheets.get(id)) as Promise<ScoreSheet | undefined>));
  if (source.length === 1 && source[0] && (source[0].markingRole === undefined || source[0].markingRole === "single")) {
    assertOfficialReferences(official, source[0]);
    return;
  }
  const marker = source.find((item) => item?.markingRole === "marker");
  const countermarker = source.find((item) => item?.markingRole === "countermarker");
  if (!marker || !countermarker || source.length !== 2 || marker.counterpartScoreSheetId !== countermarker.id || countermarker.counterpartScoreSheetId !== marker.id) throw new Error("Les fiches sources du résultat officiel ne forment pas une paire valide.");
  assertOfficialReferences(official, marker, countermarker);
}

function pairMarkerIds(first: ScoreSheet, second: ScoreSheet): string[] {
  return [...new Set([first.recordedByPersonId, second.recordedByPersonId].filter((value): value is string => Boolean(value)))];
}

async function createMany(input: CreateScoreSheetInput, roles: readonly ScoreSheetMarkingRole[]): Promise<ScoreSheet[]> {
  const stores: AppStoreName[] = ["activities", "activityCourses", "activityParticipants", "activityCourseSnapshots", "activityRulesetSnapshots", "scoreSheets"];
  return withAppTransaction(stores, "readwrite", async (tx) => {
    const activities = tx.objectStore("activities");
    const courses = tx.objectStore("activityCourses");
    const participants = tx.objectStore("activityParticipants");
    const courseSnapshots = tx.objectStore("activityCourseSnapshots");
    const rulesetSnapshots = tx.objectStore("activityRulesetSnapshots");
    const sheets = tx.objectStore("scoreSheets");
    const [activity, course, participant, courseSnapshot, rulesetSnapshot] = await Promise.all([
      requestToPromise(activities.get(input.activityId)) as Promise<Activity | undefined>,
      requestToPromise(courses.get(input.courseId)) as Promise<ActivityCourse | undefined>,
      requestToPromise(participants.get(input.activityParticipantId)) as Promise<ActivityParticipant | undefined>,
      requestToPromise(courseSnapshots.get(input.courseSnapshotId)) as Promise<ActivityCourseSnapshot | undefined>,
      requestToPromise(rulesetSnapshots.get(input.rulesetSnapshotId)) as Promise<ActivityRulesetSnapshot | undefined>,
    ]);
    if (!activity || !course || !participant || !courseSnapshot || !rulesetSnapshot) throw new Error("Activité, parcours, participant ou instantané introuvable.");
    if (activity.scoringEnabled === false) throw new Error("La saisie des scores est désactivée pour cette activité.");
    const activityDate = getLocalCalendarDate(activity.startsAt);
    if (!activityDate) throw new Error("La date de l'activité est invalide.");
    if (rulesetSnapshot.activityDate && rulesetSnapshot.activityDate !== activityDate) {
      throw new Error("La date de l'activité a changé depuis l'instantané du règlement. Réassociez le règlement au parcours avant de créer des feuilles.");
    }
    if (participant.activityId !== activity.id || activity.id !== input.activityId) throw new Error("Le participant n'appartient pas à cette activité.");
    if (participant.status === "withdrawn") throw new Error("Un participant retiré ne peut pas recevoir une nouvelle feuille.");
    validateSnapshots(course, courseSnapshot, rulesetSnapshot, input);
    const identity = identityFor(participant);
    const isCompetition = activity.type === "competition" || activity.type === "friendly_competition";
    if (isCompetition && !input.scoringCategoryId) throw new Error("La catégorie du compétiteur doit être renseignée avant la création de la feuille de compétition.");
    if (isCompetition && !participant.competitionRegistrationSnapshot) {
      throw new Error("Les informations de club et de licence doivent être confirmées par l'organisateur avant la création de la feuille de compétition.");
    }
    const result: ScoreSheet[] = [];
    const now = new Date().toISOString();
    for (const role of roles) {
      const key = entryKey(input, role);
      const byEntryKey = await requestToPromise(sheets.index("entryKey").get(key)) as ScoreSheet | undefined;
      const participantSheets = await requestToPromise(sheets.index("activityParticipantId").getAll(participant.id)) as ScoreSheet[];
      const existing = byEntryKey ?? participantSheets.find((item) => item.activityId === activity.id && item.courseId === course.id && (item.markingRole ?? "single") === role);
      if (existing) throw new Error("Une feuille existe déjà pour ce participant, ce parcours et ce rôle de marquage.");
      result.push({
        id: createCompatibleId(), kind: "entry", markingRole: role, entryKey: key,
        activityId: activity.id, courseId: course.id, activityParticipantId: participant.id,
        ...(participant.archerProfileId ? { archerProfileId: participant.archerProfileId } : {}), archerIdentity: identity,
        ...(isCompetition && participant.competitionRegistrationSnapshot
          ? { competitionRegistrationSnapshot: { ...participant.competitionRegistrationSnapshot } }
          : {}),
        courseSnapshotId: courseSnapshot.id, rulesetSnapshotId: rulesetSnapshot.id,
        shootingFormatId: input.shootingFormatId, scoringCategoryId: input.scoringCategoryId,
        status: "in_progress", recordedByPersonId: role === "marker" ? input.markerPersonId : role === "countermarker" ? input.countermarkerPersonId : input.recordedByPersonId,
        createdAt: now, updatedAt: now,
      });
    }
    if (result.length === 2) {
      result[0].counterpartScoreSheetId = result[1].id;
      result[1].counterpartScoreSheetId = result[0].id;
    }
    for (const sheet of result) await requestToPromise(sheets.add(sheet));
    return result;
  });
}

export function createScoreSheet(input: CreateScoreSheetInput): Promise<ScoreSheet> {
  return createMany(input, ["single"]).then((sheets) => sheets[0]);
}

export function createDoubleMarkedScoreSheets(input: CreateScoreSheetInput): Promise<[ScoreSheet, ScoreSheet]> {
  return createMany(input, ["marker", "countermarker"]).then((sheets) => [sheets[0], sheets[1]]);
}

/** Starts an append-only correction round by cloning both original sheets and their shots. */
export async function createDisputeRevisionPair(input: { officialScoreId: string; disputeId: string; correctionRoundId: string }): Promise<[ScoreSheet, ScoreSheet]> {
  if (!input.correctionRoundId.trim()) throw new Error("L'identifiant de ronde de correction est obligatoire.");
  return withAppTransaction(["officialScores", "competitionScoreDisputes", "scoreSheets", "shotRecords", "scoreWorkflowNotifications"], "readwrite", async (tx) => {
    const official = await requestToPromise(tx.objectStore("officialScores").get(input.officialScoreId)) as OfficialScore | undefined;
    const dispute = await requestToPromise(tx.objectStore("competitionScoreDisputes").get(input.disputeId)) as CompetitionScoreDispute | undefined;
    if (!official || !dispute || dispute.officialScoreId !== official.id || dispute.status === "resolved" || dispute.status === "rejected" || dispute.status === "withdrawn" || official.status !== "disputed" || official.pendingResolution) throw new Error("La contestation n'est pas ouverte à une nouvelle ronde de correction.");
    if (official.activeCorrectionRoundId && official.activeCorrectionRoundId !== input.correctionRoundId) throw new Error("Une autre ronde de correction est déjà en cours.");
    const sheetStore = tx.objectStore("scoreSheets");
    const existingRound = (await requestToPromise(sheetStore.index("correctionRoundId").getAll(input.correctionRoundId)) as ScoreSheet[]).sort((a, b) => (a.markingRole ?? "").localeCompare(b.markingRole ?? ""));
    if (existingRound.length) {
      if (existingRound.length !== 2 || existingRound.some((item) => item.resolutionDisputeId !== dispute.id)) throw new Error("L'identifiant de ronde est déjà utilisé par d'autres fiches.");
      return [existingRound.find((item) => item.markingRole === "marker")!, existingRound.find((item) => item.markingRole === "countermarker")!];
    }
    const original = await Promise.all(official.sourceScoreSheetIds.map((id) => requestToPromise(sheetStore.get(id)) as Promise<ScoreSheet | undefined>));
    const marker = original.find((item) => item?.markingRole === "marker");
    const countermarker = original.find((item) => item?.markingRole === "countermarker");
    if (!marker || !countermarker || !marker.recordedByPersonId || !countermarker.recordedByPersonId || original.length !== 2 || marker.activityId !== official.activityId || countermarker.activityId !== official.activityId || marker.activityParticipantId !== official.activityParticipantId || countermarker.activityParticipantId !== official.activityParticipantId || marker.courseId !== official.courseId || countermarker.courseId !== official.courseId || marker.courseSnapshotId !== official.courseSnapshotId || countermarker.courseSnapshotId !== official.courseSnapshotId || marker.rulesetSnapshotId !== official.rulesetSnapshotId || countermarker.rulesetSnapshotId !== official.rulesetSnapshotId || marker.shootingFormatId !== official.shootingFormatId || countermarker.shootingFormatId !== official.shootingFormatId || marker.scoringCategoryId !== official.scoringCategoryId || countermarker.scoringCategoryId !== official.scoringCategoryId || marker.counterpartScoreSheetId !== countermarker.id || countermarker.counterpartScoreSheetId !== marker.id) throw new Error("Les fiches initiales ou leurs responsables ne correspondent pas aux références historiques du résultat officiel.");
    const allParticipantSheets = await requestToPromise(sheetStore.index("activityParticipantId").getAll(official.activityParticipantId)) as ScoreSheet[];
    const latestRevision = (base: ScoreSheet): ScoreSheet => allParticipantSheets.filter((item) => item.revisionOfScoreSheetId === base.id && item.markingRole === base.markingRole).sort((a, b) => (b.revisionNumber ?? 0) - (a.revisionNumber ?? 0))[0] ?? base;
    const sources: [ScoreSheet, ScoreSheet] = [latestRevision(marker), latestRevision(countermarker)];
    if (sources[0].counterpartScoreSheetId !== sources[1].id || sources[1].counterpartScoreSheetId !== sources[0].id) throw new Error("Les dernières fiches de correction ne forment pas une paire réciproque.");
    assertOfficialReferences(official, sources[0], sources[1]);
    const revisionNumber = Math.max(0, ...allParticipantSheets.filter((item) => item.revisionOfScoreSheetId === marker.id || item.revisionOfScoreSheetId === countermarker.id).map((item) => item.revisionNumber ?? 0)) + 1;
    const round: [ScoreSheet, ScoreSheet] = sources.map((source) => ({
      ...source, id: createCompatibleId(), entryKey: `${source.activityId}:${source.courseId}:${source.activityParticipantId}:${source.markingRole}:revision:${input.correctionRoundId}`,
      counterpartScoreSheetId: undefined, revisionOfScoreSheetId: source.revisionOfScoreSheetId ?? source.id,
      revisionRootScoreSheetId: source.revisionRootScoreSheetId ?? source.revisionOfScoreSheetId ?? source.id,
      previousRevisionScoreSheetId: source.id, correctionRoundId: input.correctionRoundId, resolutionDisputeId: dispute.id,
      revisionNumber, status: "in_progress", scoreTotal: undefined, spotCount: undefined, targetsShot: undefined, arrowsShot: undefined,
      submittedAt: undefined, receivedAt: undefined, createdAt: new Date().toISOString(), updatedAt: undefined,
    })) as [ScoreSheet, ScoreSheet];
    round[0].counterpartScoreSheetId = round[1].id; round[1].counterpartScoreSheetId = round[0].id;
    const shotStore = tx.objectStore("shotRecords");
    for (let index = 0; index < 2; index++) {
      const source = sources[index]; const target = round[index];
      const shots = await requestToPromise(shotStore.index("scoreSheetId").getAll(source.id)) as ShotRecord[];
      await requestToPromise(sheetStore.add(target));
      for (const shot of shots) await requestToPromise(shotStore.add({ ...shot, id: createCompatibleId(), scoreSheetId: target.id, createdAt: new Date().toISOString(), updatedAt: undefined }));
    }
    await requestToPromise(tx.objectStore("officialScores").put({ ...official, activeCorrectionRoundId: input.correctionRoundId, updatedAt: new Date().toISOString() }));
    for (const personId of new Set([marker.recordedByPersonId, countermarker.recordedByPersonId].filter((value): value is string => Boolean(value)))) {
      await requestToPromise(tx.objectStore("scoreWorkflowNotifications").add({ id: createCompatibleId(), officialScoreId: official.id, disputeId: dispute.id, recipientPersonId: personId, type: "revision_requested", payload: { message: "Une nouvelle ronde de correction conjointe est disponible." }, createdAt: new Date().toISOString() } satisfies ScoreWorkflowNotification));
    }
    return round;
  });
}

export async function getScoreSheet(id: string): Promise<ScoreSheet | undefined> {
  return withAppTransaction(["scoreSheets"], "readonly", (tx) => requestToPromise(tx.objectStore("scoreSheets").get(id)) as Promise<ScoreSheet | undefined>);
}

export async function getOfficialScore(id: string): Promise<OfficialScore | undefined> {
  return withAppTransaction(["officialScores"], "readonly", (tx) => requestToPromise(tx.objectStore("officialScores").get(id)) as Promise<OfficialScore | undefined>);
}

export async function listOfficialScoresForCourse(courseId: string): Promise<OfficialScore[]> {
  return withAppTransaction(["officialScores"], "readonly", (tx) => requestToPromise(tx.objectStore("officialScores").index("courseId").getAll(courseId)) as Promise<OfficialScore[]>);
}

export async function listScoreSheetReceipts(officialScoreId: string): Promise<import("@/lib/models").ScoreSheetReceipt[]> {
  return withAppTransaction(["scoreSheetReceipts"], "readonly", (tx) => requestToPromise(tx.objectStore("scoreSheetReceipts").index("officialScoreId").getAll(officialScoreId)) as Promise<import("@/lib/models").ScoreSheetReceipt[]>);
}

export async function listScoreWorkflowNotifications(recipientPersonId: string): Promise<ScoreWorkflowNotification[]> {
  return withAppTransaction(["scoreWorkflowNotifications"], "readonly", (tx) => requestToPromise(tx.objectStore("scoreWorkflowNotifications").index("recipientPersonId").getAll(recipientPersonId)) as Promise<ScoreWorkflowNotification[]>);
}

export type TrainingScoreSheetSelection = {
  sheets: ScoreSheet[];
  duplicateCount: number;
};

/** Selects one current single-entry sheet per participant and course for training reports. */
export function selectCanonicalTrainingScoreSheets(
  sheets: ScoreSheet[],
  eligibleParticipantIds?: readonly string[],
): TrainingScoreSheetSelection {
  const eligible = eligibleParticipantIds ? new Set(eligibleParticipantIds) : undefined;
  const candidates = sheets.filter((sheet) =>
    Boolean(sheet.activityParticipantId) &&
    (!eligible || eligible.has(sheet.activityParticipantId!)) &&
    (sheet.markingRole ?? "single") === "single" &&
    !sheet.revisionOfScoreSheetId &&
    !sheet.correctionRoundId
  );
  const ordered = candidates.slice().sort((left, right) => {
    const leftDate = new Date(left.updatedAt ?? left.createdAt).getTime() || 0;
    const rightDate = new Date(right.updatedAt ?? right.createdAt).getTime() || 0;
    return leftDate - rightDate || left.id.localeCompare(right.id);
  });
  const byParticipantCourse = new Map<string, ScoreSheet>();
  for (const sheet of ordered) {
    byParticipantCourse.set(`${sheet.activityId}:${sheet.courseId}:${sheet.activityParticipantId}`, sheet);
  }
  const selected = [...byParticipantCourse.values()];
  return { sheets: selected, duplicateCount: candidates.length - selected.length };
}

export async function listScoreSheetsForCourse(activityId: string, courseId: string): Promise<ScoreSheet[]> {
  return withAppTransaction(["scoreSheets"], "readonly", async (tx) => {
    const all = await requestToPromise(tx.objectStore("scoreSheets").index("courseId").getAll(courseId)) as ScoreSheet[];
    return all.filter((sheet) => sheet.activityId === activityId);
  });
}

/**
 * Creates the missing individual sheets for every active participant in a training course.
 * Visitors are included: their frozen identity is stored on the sheet without creating a profile.
 * The format and category are taken only from the immutable course/ruleset snapshots.
 */
export async function createMissingTrainingScoreSheets(activityId: string, courseId: string): Promise<ScoreSheet[]> {
  return withAppTransaction(
    ["activities", "activityCourses", "activityParticipants", "activityCourseSnapshots", "activityRulesetSnapshots", "scoreSheets"],
    "readwrite",
    async (tx) => {
      const [activity, course] = await Promise.all([
        requestToPromise(tx.objectStore("activities").get(activityId)) as Promise<Activity | undefined>,
        requestToPromise(tx.objectStore("activityCourses").get(courseId)) as Promise<ActivityCourse | undefined>,
      ]);
      if (!activity || !course || course.activityId !== activityId) throw new Error("Activité ou parcours introuvable.");
      if (activity.type !== "individual_training" && activity.type !== "collective_training" && activity.type !== "open_training") {
        throw new Error("La création groupée de feuilles est réservée aux entraînements.");
      }
      if (activity.scoringEnabled === false) throw new Error("La saisie des scores est désactivée pour cet entraînement.");
      const courseSnapshotId = course.configurationSnapshotId;
      if (!courseSnapshotId) throw new Error("Le parcours ne possède pas d'instantané de configuration.");
      const courseSnapshot = await requestToPromise(tx.objectStore("activityCourseSnapshots").get(courseSnapshotId)) as ActivityCourseSnapshot | undefined;
      if (!courseSnapshot || courseSnapshot.activityId !== activityId || courseSnapshot.courseId !== courseId) throw new Error("L'instantané du parcours est absent ou incohérent.");
      if (course.targetMode !== "open" && course.targetCount !== undefined && courseSnapshot.targets.length !== course.targetCount) {
        throw new Error(`Renseignez les ${course.targetCount} cibles prévues avant de créer les feuilles de marque (${courseSnapshot.targets.length} renseignée(s)).`);
      }
      const rulesetSnapshotId = course.rulesetSnapshotId ?? courseSnapshot.rulesetSnapshot?.id;
      if (!rulesetSnapshotId) throw new Error("Le parcours ne possède pas d'instantané de règlement.");
      const rulesetSnapshot = await requestToPromise(tx.objectStore("activityRulesetSnapshots").get(rulesetSnapshotId)) as ActivityRulesetSnapshot | undefined;
      if (!rulesetSnapshot || rulesetSnapshot.courseId !== courseId || courseSnapshot.rulesetSnapshot?.id !== rulesetSnapshot.id) throw new Error("L'instantané du règlement est absent ou incohérent.");
      const activityDate = getLocalCalendarDate(activity.startsAt);
      if (!activityDate) throw new Error("La date de l'activité est invalide.");
      if (rulesetSnapshot.activityDate && rulesetSnapshot.activityDate !== activityDate) {
        throw new Error("La date de l'activité a changé depuis l'instantané du règlement. Réassociez le règlement au parcours avant de créer des feuilles.");
      }
      const formats = rulesetSnapshot.configuration.shootingFormats ?? [];
      const shootingFormatId = courseSnapshot.course.shootingFormatId ?? (formats.length === 1 ? formats[0].id : undefined);
      // En entraînement, même une catégorie unique dans le règlement ne doit pas
      // être attribuée implicitement à l'archer. Seule une sélection explicite
      // au niveau du parcours est conservée sur la feuille.
      const scoringCategoryId = courseSnapshot.course.scoringCategoryId;
      if (!shootingFormatId) throw new Error("Le parcours doit définir un format de tir dans son instantané.");
      const inputBase = { activityId, courseId, courseSnapshotId, rulesetSnapshotId, shootingFormatId, ...(scoringCategoryId ? { scoringCategoryId } : {}) };
      validateSnapshots(course, courseSnapshot, rulesetSnapshot, inputBase);
      const participants = await requestToPromise(tx.objectStore("activityParticipants").index("activityId").getAll(activityId)) as ActivityParticipant[];
      const sheetsStore = tx.objectStore("scoreSheets");
      const existing = await requestToPromise(sheetsStore.index("courseId").getAll(courseId)) as ScoreSheet[];
      const existingParticipants = new Set(existing.filter((sheet) => sheet.activityId === activityId && (sheet.markingRole ?? "single") === "single").map((sheet) => sheet.activityParticipantId).filter((id): id is string => Boolean(id)));
      const created: ScoreSheet[] = [];
      const now = new Date().toISOString();
      for (const participant of participants) {
        if (participant.status === "withdrawn" || existingParticipants.has(participant.id)) continue;
        const identity = identityFor(participant);
        const input = { ...inputBase, activityParticipantId: participant.id };
        const key = entryKey(input, "single");
        const sheet: ScoreSheet = {
          id: createCompatibleId(), kind: "entry", markingRole: "single", entryKey: key,
          activityId, courseId, activityParticipantId: participant.id,
          ...(participant.archerProfileId ? { archerProfileId: participant.archerProfileId } : {}),
          archerIdentity: identity, courseSnapshotId, rulesetSnapshotId, shootingFormatId,
          ...(scoringCategoryId ? { scoringCategoryId } : {}),
          status: "in_progress", createdAt: now,
        };
        await requestToPromise(sheetsStore.add(sheet));
        created.push(sheet);
      }
      return created;
    },
  );
}

async function calculateStoredTrainingSummary(tx: IDBTransaction, sheet: ScoreSheet): Promise<ReturnType<typeof calculateTrainingScoreSummary>> {
  if (!sheet.courseSnapshotId || !sheet.shootingFormatId) {
    throw new Error("La feuille ne possède pas les références nécessaires au calcul du score.");
  }
  const [snapshot, shots] = await Promise.all([
    requestToPromise(tx.objectStore("activityCourseSnapshots").get(sheet.courseSnapshotId)) as Promise<ActivityCourseSnapshot | undefined>,
    requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(sheet.id)) as Promise<ShotRecord[]>,
  ]);
  if (!snapshot) throw new Error("L'instantané du parcours est absent ; le score ne peut pas être recalculé.");
  if (snapshot.activityId !== sheet.activityId || snapshot.courseId !== sheet.courseId
    || snapshot.rulesetSnapshot?.id !== sheet.rulesetSnapshotId) {
    throw new Error("L'instantané figé ne correspond pas aux références historiques de la feuille.");
  }
  return calculateTrainingScoreSummary(snapshot, sheet.shootingFormatId, sheet.scoringCategoryId, shots, sheet.validatedTargetCount);
}

export async function saveScoreSheetSummary(id: string, summary: ScoreSummary, actorPersonId?: string): Promise<ScoreSheet> {
  validateSummary(summary);
  return withAppTransaction(["activities", "scoreSheets", "activityCourseSnapshots", "shotRecords"], "readwrite", async (tx) => {
    const store = tx.objectStore("scoreSheets");
    const sheet = await requestToPromise(store.get(id)) as ScoreSheet | undefined;
    if (!sheet) throw new Error("Feuille de saisie introuvable.");
    const activity = await requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as Activity | undefined;
    if (activity?.scoringEnabled === false) throw new Error("La saisie des scores est désactivée pour cette activité.");
    const editableTraining = Boolean(activity && ["individual_training", "collective_training", "open_training"].includes(activity.type) && sheet.markingRole === "single");
    if (sheet.revisionOfScoreSheetId && (!actorPersonId || actorPersonId !== sheet.recordedByPersonId)) throw new Error("Seul le marqueur responsable peut modifier cette fiche corrigée.");
    if (sheet.status !== "in_progress" && sheet.status !== "incomplete" && !(editableTraining && sheet.status === "completed")) throw new Error("La feuille n'est plus modifiable.");
    const training = Boolean(activity && ["individual_training", "collective_training", "open_training"].includes(activity.type));
    const calculated = training ? await calculateStoredTrainingSummary(tx, sheet) : undefined;
    // Pour un entraînement, les flèches et l'instantané figé font foi :
    // un total envoyé par l'interface n'est jamais une source de vérité.
    const authoritative = calculated ?? summary;
    const updated = {
      ...sheet,
      scoreTotal: authoritative.scoreTotal,
      spotCount: authoritative.spotCount,
      ...(calculated ? { targetsShot: calculated.targetsShot, arrowsShot: calculated.arrowsShot } : {}),
      updatedAt: new Date().toISOString(),
    };
    await requestToPromise(store.put(updated));
    return updated;
  });
}

/** Pause/reprise locale et clôture de la saisie avant soumission. */
export async function setScoreSheetEntryStatus(id: string, status: "in_progress" | "incomplete" | "completed", actorPersonId?: string): Promise<ScoreSheet> {
  return withAppTransaction(["activities", "activityCourses", "scoreSheets", "shotRecords", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("scoreSheets");
    const current = await requestToPromise(store.get(id)) as ScoreSheet | undefined;
    if (!current) throw new Error("Feuille de saisie introuvable.");
    const [activity, course] = await Promise.all([
      requestToPromise(tx.objectStore("activities").get(current.activityId)) as Promise<Activity | undefined>,
      requestToPromise(tx.objectStore("activityCourses").get(current.courseId)) as Promise<ActivityCourse | undefined>,
    ]);
    if (activity?.scoringEnabled === false) throw new Error("La saisie des scores est désactivée pour cette activité.");
    if (current.revisionOfScoreSheetId && (!actorPersonId || actorPersonId !== current.recordedByPersonId)) throw new Error("Seul le marqueur responsable peut modifier cette fiche corrigée.");
    if (current.status !== "in_progress" && current.status !== "incomplete" && current.status !== "completed") throw new Error("Une feuille soumise ne peut plus être reprise ou modifiée.");
    const now = new Date().toISOString();
    const isTraining = Boolean(activity && ["individual_training", "collective_training", "open_training"].includes(activity.type));
    const openTraining = Boolean(activity && ["individual_training", "collective_training"].includes(activity.type) && course?.targetMode === "open");
    const sharedCountValidated = Boolean(course?.validatedTargetCount && course.targetCountValidatedAt);
    if (status === "completed" && openTraining && !current.validatedTargetCount
      && !(activity?.type === "collective_training" && sharedCountValidated)) {
      throw new Error("Le nombre final de cibles doit être validé pour cet archer avant de terminer sa feuille.");
    }
    const calculated = status !== "in_progress" && isTraining ? await calculateStoredTrainingSummary(tx, current) : undefined;
    const updated: ScoreSheet = {
      ...current,
      status,
      updatedAt: now,
      ...(status === "incomplete" ? { incompleteAt: now } : {}),
      ...(status === "completed" ? { completedAt: now } : {}),
      ...(status !== "incomplete" ? { incompleteAt: undefined } : {}),
      ...(status !== "completed" ? { completedAt: undefined } : {}),
      ...(calculated ? {
        scoreTotal: calculated.scoreTotal,
        spotCount: calculated.spotCount,
        targetsShot: calculated.targetsShot,
        arrowsShot: calculated.arrowsShot,
      } : {}),
    };
    await requestToPromise(store.put(updated));
    return updated;
  });
}

/** Valide en une opération toutes les feuilles individuelles encore ouvertes d’un parcours d’entraînement. */
export async function completeTrainingScoreSheets(activityId: string, courseId: string): Promise<ScoreSheet[]> {
  return withAppTransaction(["activities", "activityCourses", "activityParticipants", "scoreSheets", "shotRecords", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const [activity, course, participants] = await Promise.all([
      requestToPromise(tx.objectStore("activities").get(activityId)) as Promise<Activity | undefined>,
      requestToPromise(tx.objectStore("activityCourses").get(courseId)) as Promise<ActivityCourse | undefined>,
      requestToPromise(tx.objectStore("activityParticipants").index("activityId").getAll(activityId)) as Promise<ActivityParticipant[]>,
    ]);
    if (!activity || !course || course.activityId !== activityId) throw new Error("Activité ou parcours introuvable.");
    if (!["individual_training", "collective_training", "open_training"].includes(activity.type)) throw new Error("La validation groupée est réservée aux entraînements.");
    if (activity.scoringEnabled === false) throw new Error("La saisie des scores est désactivée pour cet entraînement.");
    const allSheets = (await requestToPromise(tx.objectStore("scoreSheets").index("courseId").getAll(courseId)) as ScoreSheet[])
      .filter((sheet) => sheet.activityId === activityId);
    const eligibleParticipantIds = participants.filter((participant) => participant.status !== "withdrawn").map((participant) => participant.id);
    const canonical = selectCanonicalTrainingScoreSheets(allSheets, eligibleParticipantIds).sheets;
    const pending = canonical.filter((sheet) => sheet.status === "in_progress" || sheet.status === "incomplete");
    if (course.targetMode === "open" && activity.type === "collective_training"
      && (!course.validatedTargetCount || !course.targetCountValidatedAt)) {
      throw new Error("Validez d'abord le nombre final commun de cibles du parcours Open.");
    }
    if (course.targetMode === "open" && activity.type === "individual_training"
      && pending.some((sheet) => !sheet.validatedTargetCount)) {
      throw new Error("Validez le nombre final de cibles sur chaque feuille Open avant la validation groupée.");
    }
    const now = new Date().toISOString();
    const completed: ScoreSheet[] = [];
    for (const sheet of pending) {
      const calculated = await calculateStoredTrainingSummary(tx, sheet);
      const updated: ScoreSheet = {
        ...sheet,
        status: "completed",
        completedAt: now,
        incompleteAt: undefined,
        updatedAt: now,
        scoreTotal: calculated.scoreTotal,
        spotCount: calculated.spotCount,
        targetsShot: calculated.targetsShot,
        arrowsShot: calculated.arrowsShot,
      };
      await requestToPromise(tx.objectStore("scoreSheets").put(updated));
      completed.push(updated);
    }
    return completed;
  });
}

function validateSummary(summary: ScoreSummary): void {
  if (!Number.isFinite(summary.scoreTotal) || !Number.isInteger(summary.spotCount) || summary.spotCount < 0
    || (summary.targetsShot !== undefined && (!Number.isInteger(summary.targetsShot) || summary.targetsShot < 0))
    || (summary.arrowsShot !== undefined && (!Number.isInteger(summary.arrowsShot) || summary.arrowsShot < 0))) throw new Error("Le résumé transmis est invalide.");
}

/** Compare les saisies puis consigne la première réception dans une transaction unique. */
export async function submitScoreSheet(id: string, summary: ScoreSummary, receivedByPersonId: string, requestId = createCompatibleId(), submittedByPersonId = receivedByPersonId): Promise<SubmissionResult> {
  validateSummary(summary);
  const stores: AppStoreName[] = ["activities", "activityCourses", "activityParticipants", "activityCourseSnapshots", "activityRulesetSnapshots", "scoreSheets", "officialScores", "scoreSheetReceipts", "competitionScoreDisputes", "competitionScoreDisputeEvents", "scoreWorkflowNotifications"];
  return withAppTransaction(stores, "readwrite", async (tx) => {
    const sheets = tx.objectStore("scoreSheets");
    const officialScores = tx.objectStore("officialScores");
    const receipts = tx.objectStore("scoreSheetReceipts");
    const sheet = await requestToPromise(sheets.get(id)) as ScoreSheet | undefined;
    if (!sheet) throw new Error("Feuille de saisie introuvable.");
    if (!sheet.activityParticipantId || !sheet.courseSnapshotId || !sheet.rulesetSnapshotId || !sheet.shootingFormatId || !sheet.scoringCategoryId) throw new Error("La feuille ne possède pas les références obligatoires pour une soumission.");
    const [activity, course, participant, courseSnapshot, rulesetSnapshot] = await Promise.all([
      requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as Promise<Activity | undefined>,
      requestToPromise(tx.objectStore("activityCourses").get(sheet.courseId)) as Promise<ActivityCourse | undefined>,
      requestToPromise(tx.objectStore("activityParticipants").get(sheet.activityParticipantId)) as Promise<ActivityParticipant | undefined>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").get(sheet.courseSnapshotId)) as Promise<ActivityCourseSnapshot | undefined>,
      requestToPromise(tx.objectStore("activityRulesetSnapshots").get(sheet.rulesetSnapshotId)) as Promise<ActivityRulesetSnapshot | undefined>,
    ]);
    if (!activity || !course || !participant || !courseSnapshot || !rulesetSnapshot || activity.id !== sheet.activityId || course.activityId !== activity.id || participant.activityId !== activity.id || participant.id !== sheet.activityParticipantId) throw new Error("Les relations de l'activité, du parcours, du participant ou des snapshots sont invalides.");
    validateSnapshots(course, courseSnapshot, rulesetSnapshot, { activityId: sheet.activityId, courseId: sheet.courseId, courseSnapshotId: sheet.courseSnapshotId, rulesetSnapshotId: sheet.rulesetSnapshotId, shootingFormatId: sheet.shootingFormatId, scoringCategoryId: sheet.scoringCategoryId });
    if (sheet.archerProfileId !== participant.archerProfileId || JSON.stringify(sheet.archerIdentity) !== JSON.stringify(identityFor(participant))) throw new Error("L'identité historique de la feuille ne correspond pas au participant.");
     const isCompetition = activity.type === "competition" || activity.type === "friendly_competition";
     if (isCompetition && (!participant.competitionRegistrationSnapshot || JSON.stringify(sheet.competitionRegistrationSnapshot ?? null) !== JSON.stringify(participant.competitionRegistrationSnapshot))) {
       throw new Error("Les données de club et de licence de la feuille ne correspondent plus à l'inscription validée.");
     }
    if (!receivedByPersonId.trim() || !submittedByPersonId.trim()) throw new Error("Les identités de soumission et réception sont obligatoires.");
    if (sheet.markingRole === "single") {
      const all = await requestToPromise(sheets.index("activityParticipantId").getAll(sheet.activityParticipantId ?? "")) as ScoreSheet[];
      if (all.filter((item) => item.activityId === sheet.activityId && item.courseId === sheet.courseId).length !== 1) throw new Error("Une saisie simple ne peut pas coexister avec d'autres rôles pour ce participant et ce parcours.");
    }
    const priorReceipt = await requestToPromise(receipts.index("requestId").get(requestId)) as import("@/lib/models").ScoreSheetReceipt | undefined;
    if (priorReceipt) {
      const exact = priorReceipt.scoreSheetId === id && priorReceipt.receivedByPersonId === receivedByPersonId && (priorReceipt.submittedByPersonId ?? priorReceipt.receivedByPersonId) === submittedByPersonId && (priorReceipt.markingRole ?? "single") === (sheet.markingRole ?? "single") && priorReceipt.sportingScore === summary.scoreTotal && priorReceipt.spotCount === summary.spotCount;
      if (!exact) throw new Error("Collision de requestId : la requête ne correspond pas à la réception initiale.");
      const existing = await requestToPromise(officialScores.get(priorReceipt.officialScoreId)) as OfficialScore | undefined;
      if (existing) return priorReceipt.disposition === "divergent" ? { status: "divergent", officialScore: existing, submitted: summary } : { status: "repeat", officialScore: existing };
    }
    if (!sheet || !sheet.activityParticipantId || !sheet.courseSnapshotId || !sheet.rulesetSnapshotId || !sheet.shootingFormatId || !sheet.scoringCategoryId) throw new Error("La feuille ne possède pas les références obligatoires pour une soumission.");
    if (sheet.status !== "completed") throw new Error("La saisie doit être clôturée avant sa soumission.");
    if (sheet.recordedByPersonId && sheet.recordedByPersonId !== submittedByPersonId) throw new Error("Seul le responsable de cette fiche peut la soumettre.");
    if (sheet.scoreTotal === undefined || sheet.spotCount === undefined || sheet.scoreTotal !== summary.scoreTotal || sheet.spotCount !== summary.spotCount) throw new Error("Le résumé transmis ne correspond pas au résumé enregistré sur la feuille.");
    if (sheet.markingRole === "marker" || sheet.markingRole === "countermarker") {
      if (!sheet.counterpartScoreSheetId) throw new Error("La saisie opposée du double marquage est introuvable.");
      const counterpart = await requestToPromise(sheets.get(sheet.counterpartScoreSheetId)) as ScoreSheet | undefined;
      if (!counterpart || counterpart.counterpartScoreSheetId !== sheet.id || counterpart.activityId !== sheet.activityId || counterpart.activityParticipantId !== sheet.activityParticipantId || counterpart.courseId !== sheet.courseId || counterpart.courseSnapshotId !== sheet.courseSnapshotId || counterpart.rulesetSnapshotId !== sheet.rulesetSnapshotId || counterpart.shootingFormatId !== sheet.shootingFormatId || counterpart.scoringCategoryId !== sheet.scoringCategoryId || counterpart.archerProfileId !== sheet.archerProfileId || JSON.stringify(counterpart.archerIdentity) !== JSON.stringify(sheet.archerIdentity) || counterpart.markingRole === sheet.markingRole || !["marker", "countermarker"].includes(counterpart.markingRole ?? "")) throw new Error("La paire de double marquage est incomplète ou incohérente.");
      const group = await requestToPromise(sheets.index("activityParticipantId").getAll(sheet.activityParticipantId)) as ScoreSheet[];
      const members = group.filter((item) => item.activityId === sheet.activityId && item.courseId === sheet.courseId && item.activityParticipantId === sheet.activityParticipantId && (sheet.correctionRoundId ? item.correctionRoundId === sheet.correctionRoundId : !item.correctionRoundId));
      if (members.length !== 2 || !members.some((item) => item.id === sheet.id) || !members.some((item) => item.id === counterpart.id) || new Set(members.map((item) => item.markingRole)).size !== 2) throw new Error("Le double marquage doit contenir exactement un marqueur et un contre-marqueur.");
      if (counterpart.status !== "completed" && counterpart.status !== "submitted") throw new Error("La saisie opposée n'est pas dans un état compatible avec la soumission.");
      if (counterpart.scoreTotal === undefined || counterpart.spotCount === undefined) throw new Error("La saisie opposée ne possède pas encore de résumé.");
      const officialKey = `${sheet.activityId}:${sheet.courseId}:${sheet.activityParticipantId}`;
      const existingOfficial = await requestToPromise(officialScores.index("participantCourseKey").get(officialKey)) as OfficialScore | undefined;
      const counterpartReceived = counterpart.status === "submitted" && (await requestToPromise(receipts.index("scoreSheetId").getAll(counterpart.id)) as ScoreSheetReceipt[]).some((receipt) => !existingOfficial || receipt.officialScoreId === existingOfficial.id);
      if (counterpartReceived && (counterpart.scoreTotal !== summary.scoreTotal || counterpart.spotCount !== summary.spotCount)) {
        let official = existingOfficial;
        if (official) {
          assertOfficialReferences(official, sheet, counterpart);
          const now = new Date().toISOString();
          await requestToPromise(receipts.add({ id: createCompatibleId(), requestId, officialScoreId: official.id, scoreSheetId: sheet.id, receivedByPersonId, submittedByPersonId, markingRole: sheet.markingRole ?? "single", sportingScore: summary.scoreTotal, spotCount: summary.spotCount, disposition: "divergent", receivedAt: now }));
          official = { ...official, statusBeforeDispute: official.status === "disputed" ? official.statusBeforeDispute ?? "received" : official.status, status: "disputed", pendingResolution: undefined, activeCorrectionRoundId: undefined, updatedAt: now };
          await requestToPromise(officialScores.put(official));
          const disputesStore = tx.objectStore("competitionScoreDisputes");
          const openDisputes = (await requestToPromise(disputesStore.index("officialScoreId").getAll(official.id)) as CompetitionScoreDispute[]).filter((item) => item.status !== "resolved" && item.status !== "rejected" && item.status !== "withdrawn");
          if (!sheet.correctionRoundId && !openDisputes.length) {
            const dispute: CompetitionScoreDispute = { id: createCompatibleId(), officialScoreId: official.id, scoreSheetId: sheet.id, filedByPersonId: submittedByPersonId, reason: "Divergence entre les fiches du marqueur et du contre-marqueur.", status: "open", filedAt: now, createdAt: now };
            const event: CompetitionScoreDisputeEvent = { id: createCompatibleId(), disputeId: dispute.id, officialScoreId: official.id, toStatus: "open", actorPersonId: submittedByPersonId, note: dispute.reason, occurredAt: now };
            await requestToPromise(disputesStore.add(dispute));
            await requestToPromise(tx.objectStore("competitionScoreDisputeEvents").add(event));
          }
          const recipients = pairMarkerIds(sheet, counterpart);
          const firstReceipt = (await requestToPromise(receipts.index("officialScoreId").getAll(official.id)) as ScoreSheetReceipt[]).find((receipt) => receipt.scoreSheetId === counterpart.id);
          for (const recipientPersonId of recipients) await requestToPromise(tx.objectStore("scoreWorkflowNotifications").add({ id: createCompatibleId(), officialScoreId: official.id, scoreSheetId: sheet.id, recipientPersonId, type: sheet.correctionRoundId ? "revision_divergent" : "divergence_opened", payload: { score: summary.scoreTotal, spotCount: summary.spotCount, previousScore: firstReceipt?.sportingScore, previousSpotCount: firstReceipt?.spotCount, message: "Les deux fiches ne concordent pas." }, createdAt: now } satisfies ScoreWorkflowNotification));
          await requestToPromise(sheets.put({ ...sheet, recordedByPersonId: sheet.recordedByPersonId ?? submittedByPersonId, status: "submitted", submittedAt: now, submittedByPersonId, receivedAt: now, updatedAt: now }));
          return { status: "divergent", officialScore: official, submitted: summary };
        }
        throw new Error("Divergence entre marqueur et contre-marqueur : la soumission est bloquée.");
      }
    }
    const key = `${sheet.activityId}:${sheet.courseId}:${sheet.activityParticipantId}`;
    let official = await requestToPromise(officialScores.index("participantCourseKey").get(key)) as OfficialScore | undefined;
    const now = new Date().toISOString();
    if (sheet.correctionRoundId && sheet.recordedByPersonId && sheet.recordedByPersonId !== submittedByPersonId) throw new Error("Seul l'auteur de cette fiche corrigée peut la soumettre.");
    if (official && sheet.counterpartScoreSheetId) {
      const counterpart = await requestToPromise(sheets.get(sheet.counterpartScoreSheetId)) as ScoreSheet | undefined;
      if (!counterpart || counterpart.counterpartScoreSheetId !== sheet.id) throw new Error("Les références réciproques des fiches sont invalides.");
      assertOfficialReferences(official, sheet, counterpart);
    } else if (official) assertOfficialReferences(official, sheet);
    let disposition: import("@/lib/models").ScoreSheetReceipt["disposition"];
    let status: SubmissionResult["status"];
    if (!official) {
      const identity = sheet.archerIdentity;
      if (!identity) throw new Error("L'identité historique de l'archer est absente.");
      official = {
        id: createCompatibleId(), participantCourseKey: key, activityId: sheet.activityId, courseId: sheet.courseId,
        activityParticipantId: sheet.activityParticipantId, archerProfileId: sheet.archerProfileId, archerIdentity: identity,
        competitionRegistrationSnapshot: sheet.competitionRegistrationSnapshot ? { ...sheet.competitionRegistrationSnapshot } : undefined,
        courseSnapshotId: sheet.courseSnapshotId, rulesetSnapshotId: sheet.rulesetSnapshotId,
        shootingFormatId: sheet.shootingFormatId, scoringCategoryId: sheet.scoringCategoryId,
        sourceScoreSheetIds: sheet.counterpartScoreSheetId ? [sheet.id, sheet.counterpartScoreSheetId] : [sheet.id],
        sportingScore: summary.scoreTotal, officialScore: summary.scoreTotal, spotCount: summary.spotCount,
        status: "received", firstReceivedAt: now, receivedByPersonId, createdAt: now,
      };
      await requestToPromise(officialScores.add(official));
      disposition = "first_received"; status = "received";
    } else if (sheet.correctionRoundId) {
      if (!official || official.status !== "disputed" || official.activeCorrectionRoundId !== sheet.correctionRoundId) throw new Error("La ronde de correction n'est plus active.");
      const counterpartReceipts = sheet.counterpartScoreSheetId ? await requestToPromise(receipts.index("scoreSheetId").getAll(sheet.counterpartScoreSheetId)) as ScoreSheetReceipt[] : [];
      const counterpartSubmitted = counterpartReceipts.some((receipt) => receipt.officialScoreId === official!.id && receipt.disposition === "revision_submitted" && receipt.sportingScore === summary.scoreTotal && receipt.spotCount === summary.spotCount);
      disposition = "revision_submitted"; status = "revision_received";
      if (counterpartSubmitted) {
        const openDisputes = await requestToPromise(tx.objectStore("competitionScoreDisputes").index("officialScoreId").getAll(official.id)) as CompetitionScoreDispute[];
        official = { ...official, pendingResolution: { method: "joint_marker_revision", score: summary.scoreTotal, spotCount: summary.spotCount, sourceScoreSheetIds: [sheet.id, sheet.counterpartScoreSheetId!], disputeIds: openDisputes.filter((item) => item.status !== "resolved" && item.status !== "rejected" && item.status !== "withdrawn").map((item) => item.id), proposedAt: now }, updatedAt: now };
        for (const recipientPersonId of pairMarkerIds(sheet, await requestToPromise(sheets.get(sheet.counterpartScoreSheetId!)) as ScoreSheet)) await requestToPromise(tx.objectStore("scoreWorkflowNotifications").add({ id: createCompatibleId(), officialScoreId: official.id, disputeId: sheet.resolutionDisputeId, scoreSheetId: sheet.id, recipientPersonId, type: "revision_received", payload: { score: summary.scoreTotal, spotCount: summary.spotCount, message: "Les fiches corrigées concordent et attendent la validation de l'organisateur." }, createdAt: now } satisfies ScoreWorkflowNotification));
      }
      await requestToPromise(officialScores.put(official));
    } else if (official.sportingScore === summary.scoreTotal && official.spotCount === summary.spotCount) {
      disposition = "identical_repeat"; status = "repeat";
    } else {
      disposition = "divergent"; status = "divergent";
      official = { ...official, statusBeforeDispute: official.status === "disputed" ? official.statusBeforeDispute ?? "received" : official.status, status: "disputed", updatedAt: now };
      await requestToPromise(officialScores.put(official));
    }
    if (status === "received" || status === "repeat" || status === "revision_received") await requestToPromise(sheets.put({ ...sheet, recordedByPersonId: sheet.recordedByPersonId ?? submittedByPersonId, scoreTotal: summary.scoreTotal, spotCount: summary.spotCount, status: "submitted", submittedAt: now, submittedByPersonId, receivedAt: now, updatedAt: now }));
    await requestToPromise(receipts.add({ id: createCompatibleId(), requestId, officialScoreId: official.id, scoreSheetId: sheet.id, receivedByPersonId, submittedByPersonId, markingRole: sheet.markingRole ?? "single", sportingScore: summary.scoreTotal, spotCount: summary.spotCount, disposition, receivedAt: now }));
    // Signal atomiquement à l'organisateur qu'une paire concordante est prête à vérifier.
    // L'événement reste en attente locale : il ne prétend pas avoir été distribué.
    const concordantPairReady = Boolean(sheet.counterpartScoreSheetId) && (
      status === "repeat" || (status === "revision_received" && Boolean(official.pendingResolution))
    );
    if (concordantPairReady && sheet.counterpartScoreSheetId) {
      const pairIds = [sheet.id, sheet.counterpartScoreSheetId].sort();
      const notifications = tx.objectStore("scoreWorkflowNotifications");
      const priorEvents = await requestToPromise(notifications.index("officialScoreId").getAll(official.id)) as ScoreWorkflowNotification[];
      const alreadyQueued = priorEvents.some((event) =>
        event.type === "submitted_to_organizer" &&
        JSON.stringify((event.scoreSheetIds ?? []).slice().sort()) === JSON.stringify(pairIds) &&
        event.payload.score === summary.scoreTotal &&
        event.payload.spotCount === summary.spotCount
      );
      if (!alreadyQueued) {
        await requestToPromise(notifications.add({
          id: createCompatibleId(),
          officialScoreId: official.id,
          recipientPersonId: receivedByPersonId,
          type: "submitted_to_organizer",
          activityId: sheet.activityId,
          activityParticipantId: sheet.activityParticipantId,
          courseId: sheet.courseId,
          pelotonId: sheet.pelotonId,
          scoreSheetIds: pairIds,
          processingStatus: "pending",
          payload: {
            score: summary.scoreTotal,
            spotCount: summary.spotCount,
            message: "Les deux fiches concordent. Le résultat attend la vérification et la validation de l'organisateur.",
          },
          createdAt: now,
        } satisfies ScoreWorkflowNotification));
      }
    }
    if (sheet.correctionRoundId && disposition === "revision_submitted" && !official.pendingResolution && sheet.counterpartScoreSheetId) {
      const counterpart = await requestToPromise(sheets.get(sheet.counterpartScoreSheetId)) as ScoreSheet;
      for (const recipientPersonId of pairMarkerIds(sheet, counterpart)) await requestToPromise(tx.objectStore("scoreWorkflowNotifications").add({ id: createCompatibleId(), officialScoreId: official.id, disputeId: sheet.resolutionDisputeId, scoreSheetId: sheet.id, recipientPersonId, type: "revision_received", payload: { score: summary.scoreTotal, spotCount: summary.spotCount, message: "Une fiche corrigée a été reçue; la seconde fiche reste attendue." }, createdAt: now } satisfies ScoreWorkflowNotification));
    }
    return status === "divergent" ? { status, officialScore: official, submitted: summary } : { status: official.pendingResolution ? "pending_validation" : status, officialScore: official };
  });
}

export async function validateOfficialScore(id: string, validatedByPersonId: string): Promise<OfficialScore> {
  if (!validatedByPersonId.trim()) throw new Error("L'identité du validateur est obligatoire.");
  return withAppTransaction(["officialScores", "scoreSheetReceipts", "scoreSheetReceiptResolutions", "competitionScoreDisputes", "competitionScoreDisputeEvents", "scoreWorkflowNotifications", "scoreSheets", "manualPelotonScoreSheets", "competitionScoreCorrections"], "readwrite", async (tx) => {
    const store = tx.objectStore("officialScores");
    const current = await requestToPromise(store.get(id)) as OfficialScore | undefined;
    if (!current) throw new Error("Résultat officiel introuvable.");
    if (current.status === "validated") throw new Error("Ce résultat officiel est déjà validé.");
    await assertOfficialSourceSheets(tx, current);
    const [receipts, resolutions, disputes] = await Promise.all([
      requestToPromise(tx.objectStore("scoreSheetReceipts").index("officialScoreId").getAll(id)) as Promise<ScoreSheetReceipt[]>,
      requestToPromise(tx.objectStore("scoreSheetReceiptResolutions").index("officialScoreId").getAll(id)) as Promise<ScoreSheetReceiptResolution[]>,
      requestToPromise(tx.objectStore("competitionScoreDisputes").index("officialScoreId").getAll(id)) as Promise<CompetitionScoreDispute[]>,
    ]);
    const resolvedIds = new Set(resolutions.flatMap((resolution) => resolution.divergentReceiptIds));
    const now = new Date().toISOString();
    const openDisputes = disputes.filter((item) => item.status !== "resolved" && item.status !== "rejected" && item.status !== "withdrawn");
    let updated: OfficialScore;
    if (current.status === "disputed") {
      const proposal = current.pendingResolution;
      if (!proposal || openDisputes.length === 0 || proposal.disputeIds.slice().sort().join("|") !== openDisputes.map((item) => item.id).sort().join("|")) throw new Error("La procédure de résolution n'est pas terminée ou les contestations ont changé.");
      if (proposal.method === "joint_marker_revision") {
        if (proposal.sourceScoreSheetIds.length !== 2) throw new Error("La résolution conjointe exige deux nouvelles fiches.");
        const [left, right] = await Promise.all(proposal.sourceScoreSheetIds.map((sheetId) => requestToPromise(tx.objectStore("scoreSheets").get(sheetId)) as Promise<ScoreSheet | undefined>));
        if (!left || !right || left.correctionRoundId !== current.activeCorrectionRoundId || right.correctionRoundId !== current.activeCorrectionRoundId || left.resolutionDisputeId !== right.resolutionDisputeId || !left.resolutionDisputeId || !proposal.disputeIds.includes(left.resolutionDisputeId) || left.counterpartScoreSheetId !== right.id || right.counterpartScoreSheetId !== left.id || left.revisionOfScoreSheetId === undefined || right.revisionOfScoreSheetId === undefined || left.markingRole === right.markingRole || !["marker", "countermarker"].includes(left.markingRole ?? "") || !["marker", "countermarker"].includes(right.markingRole ?? "") || left.status !== "submitted" || right.status !== "submitted" || left.scoreTotal !== proposal.score || right.scoreTotal !== proposal.score || left.spotCount !== proposal.spotCount || right.spotCount !== proposal.spotCount) throw new Error("Les deux fiches corrigées ne sont pas soumises et concordantes.");
        assertOfficialReferences(current, left, right);
        for (const sheet of [left, right]) if (!receipts.some((receipt) => receipt.scoreSheetId === sheet.id && receipt.disposition === "revision_submitted" && receipt.sportingScore === proposal.score && receipt.spotCount === proposal.spotCount)) throw new Error("La soumission des deux fiches corrigées n'est pas enregistrée.");
      } else if (current.officialScore !== proposal.score || current.spotCount !== proposal.spotCount) throw new Error("La correction de l'organisateur n'est pas enregistrée sur le résultat officiel.");
      const unresolved = receipts.filter((receipt) => receipt.disposition === "divergent" && !resolvedIds.has(receipt.id));
      if (unresolved.length) {
        const selected = receipts.find((receipt) => proposal.sourceScoreSheetIds.includes(receipt.scoreSheetId)) ?? receipts.find((receipt) => receipt.disposition !== "divergent");
        if (!selected) throw new Error("Aucun reçu ne permet de clôturer la divergence.");
        await requestToPromise(tx.objectStore("scoreSheetReceiptResolutions").add({ id: createCompatibleId(), officialScoreId: id, divergentReceiptIds: unresolved.map((receipt) => receipt.id), selectedReceiptId: selected.id, selectedScoreSheetId: selected.scoreSheetId, selectedSportingScore: selected.sportingScore, selectedSpotCount: selected.spotCount, method: proposal.method, selectedOfficialScore: proposal.score, selectedOfficialSpotCount: proposal.spotCount, reason: proposal.reason ?? "Résultat validé par l'organisateur après examen.", resolvedByPersonId: validatedByPersonId, resolvedAt: now } satisfies ScoreSheetReceiptResolution));
      }
      if (proposal.method === "joint_marker_revision") {
        for (const field of ["officialScore", "spotCount"] as const) {
          const previous = field === "officialScore" ? current.officialScore : current.spotCount;
          const next = field === "officialScore" ? proposal.score : proposal.spotCount;
          if (previous !== next) await requestToPromise(tx.objectStore("competitionScoreCorrections").add({ id: createCompatibleId(), officialScoreId: current.id, field, previousValue: String(previous), newValue: String(next), previousSportingScore: current.sportingScore, previousOfficialScore: current.officialScore, newOfficialScore: proposal.score, previousSpotCount: current.spotCount, newSpotCount: proposal.spotCount, reason: "Fiches du marqueur et du contre-marqueur corrigées conjointement.", correctedByPersonId: validatedByPersonId, correctedAt: now, createdAt: now } satisfies CompetitionScoreCorrection));
        }
      }
      updated = { ...current, officialScore: proposal.score, spotCount: proposal.spotCount, sourceScoreSheetIds: proposal.sourceScoreSheetIds, status: "validated", statusBeforeDispute: undefined, pendingResolution: undefined, activeCorrectionRoundId: undefined, validatedAt: now, validatedByPersonId, updatedAt: now };
      for (const dispute of openDisputes) {
        await requestToPromise(tx.objectStore("competitionScoreDisputes").put({ ...dispute, status: "resolved", resolutionMethod: proposal.method, correctionRoundId: proposal.method === "joint_marker_revision" ? current.activeCorrectionRoundId : undefined, decision: proposal.reason ?? "Résultat validé par l'organisateur.", resolvedByPersonId: validatedByPersonId, resolvedAt: now, updatedAt: now }));
        await requestToPromise(tx.objectStore("competitionScoreDisputeEvents").add({ id: createCompatibleId(), disputeId: dispute.id, officialScoreId: id, fromStatus: dispute.status, toStatus: "resolved", actorPersonId: validatedByPersonId, note: proposal.reason ?? "Résultat validé par l'organisateur.", occurredAt: now } satisfies CompetitionScoreDisputeEvent));
      }
      for (const sheetId of proposal.sourceScoreSheetIds) {
        const source = await requestToPromise(tx.objectStore("scoreSheets").get(sheetId)) as ScoreSheet | undefined;
        if (source?.recordedByPersonId) await requestToPromise(tx.objectStore("scoreWorkflowNotifications").add({ id: createCompatibleId(), officialScoreId: id, disputeId: proposal.disputeIds[0], scoreSheetId: source.id, recipientPersonId: source.recordedByPersonId, type: proposal.method === "organizer_correction" ? "organizer_decision" : "final_validated", payload: { score: proposal.score, spotCount: proposal.spotCount, reason: proposal.reason, message: "Le résultat a été validé par l'organisateur." }, createdAt: now } satisfies ScoreWorkflowNotification));
      }
    } else {
      if (openDisputes.length || receipts.some((receipt) => receipt.disposition === "divergent" && !resolvedIds.has(receipt.id))) throw new Error("Une contestation ou une réception divergente doit suivre une procédure avant validation.");
      if (current.status !== "received" && current.status !== "verified" && current.status !== "corrected") throw new Error("Ce résultat ne peut pas être validé dans son état actuel.");
      updated = { ...current, status: "validated", validatedAt: now, validatedByPersonId, updatedAt: now };
    }
    await requestToPromise(store.put(updated));
    return updated;
  });
}

/** Proposes the organizer's choice; only validateOfficialScore closes the divergence and disputes. */
export async function resolveScoreSheetDivergence(input: { officialScoreId: string; selectedReceiptId: string; reason: string; resolvedByPersonId: string }): Promise<{ officialScore: OfficialScore; resolution?: ScoreSheetReceiptResolution; corrections: CompetitionScoreCorrection[] }> {
  const reason = input.reason.trim();
  if (!reason || !input.resolvedByPersonId.trim()) throw new Error("Le motif et l'auteur de la résolution sont obligatoires.");
  return withAppTransaction(["officialScores", "scoreSheetReceipts", "competitionScoreCorrections", "competitionScoreDisputes", "scoreSheets", "manualPelotonScoreSheets"], "readwrite", async (tx) => {
    const officialStore = tx.objectStore("officialScores");
    const official = await requestToPromise(officialStore.get(input.officialScoreId)) as OfficialScore | undefined;
    if (!official) throw new Error("Résultat officiel introuvable.");
    await assertOfficialSourceSheets(tx, official);
    if (official.status !== "disputed" || official.pendingResolution) throw new Error("Le résultat n'attend pas une décision organisateur.");
    const receipts = await requestToPromise(tx.objectStore("scoreSheetReceipts").index("officialScoreId").getAll(official.id)) as ScoreSheetReceipt[];
    const disputes = await requestToPromise(tx.objectStore("competitionScoreDisputes").index("officialScoreId").getAll(official.id)) as import("@/lib/models").CompetitionScoreDispute[];
    const openDisputes = disputes.filter((item) => item.status !== "resolved" && item.status !== "rejected" && item.status !== "withdrawn");
    if (!openDisputes.length) throw new Error("Aucune contestation n'attend de résolution.");
    const selected = receipts.find((receipt) => receipt.id === input.selectedReceiptId);
    if (!selected) throw new Error("La réception sélectionnée ne concerne pas ce résultat officiel.");
    const now = new Date().toISOString();
    const updated: OfficialScore = { ...official, officialScore: selected.sportingScore, spotCount: selected.spotCount, pendingResolution: { method: "organizer_correction", score: selected.sportingScore, spotCount: selected.spotCount, sourceScoreSheetIds: official.sourceScoreSheetIds, disputeIds: openDisputes.map((item) => item.id), reason, proposedByPersonId: input.resolvedByPersonId, proposedAt: now }, updatedAt: now };
    const correctionBase = {
      officialScoreId: official.id, previousSportingScore: official.sportingScore,
      previousOfficialScore: official.officialScore, newOfficialScore: updated.officialScore,
      previousSpotCount: official.spotCount, newSpotCount: updated.spotCount,
      reason, correctedByPersonId: input.resolvedByPersonId, correctedAt: now, createdAt: now,
    };
    const corrections: CompetitionScoreCorrection[] = [];
    if (official.officialScore !== updated.officialScore) corrections.push({
      ...correctionBase, id: createCompatibleId(), field: "officialScore",
      previousValue: String(official.officialScore), newValue: String(updated.officialScore),
    });
    if (official.spotCount !== updated.spotCount) corrections.push({
      ...correctionBase, id: createCompatibleId(), field: "spotCount",
      previousValue: String(official.spotCount), newValue: String(updated.spotCount),
    });
    for (const correction of corrections) await requestToPromise(tx.objectStore("competitionScoreCorrections").add(correction));
    await requestToPromise(officialStore.put(updated));
    return { officialScore: updated, corrections };
  });
}

/**
 * Supprime définitivement une feuille d'entraînement du compte de son archer.
 * La copie éventuelle dans Mes Activités et les tirs associés sont supprimés
 * dans la même transaction ; les feuilles de compétition restent intouchables.
 */
export async function deleteTrainingScoreSheetForArcher(archerProfileId: string, scoreSheetId: string): Promise<void> {
  if (!archerProfileId.trim() || !scoreSheetId.trim()) throw new Error("L'archer et la feuille sont obligatoires.");
  return withAppTransaction(
    ["activities", "activityParticipants", "scoreSheets", "shotRecords", "personalActivityRecords"],
    "readwrite",
    async (tx) => {
      const sheets = tx.objectStore("scoreSheets");
      const sheet = await requestToPromise(sheets.get(scoreSheetId)) as ScoreSheet | undefined;
      if (!sheet) return;
      if (sheet.archerProfileId !== archerProfileId) throw new Error("Cette feuille n'appartient pas à cet archer.");
      if ((sheet.markingRole ?? "single") !== "single" || sheet.revisionOfScoreSheetId || sheet.correctionRoundId) {
        throw new Error("Seule une feuille individuelle d'entraînement peut être supprimée par l'archer.");
      }
      const [activity, participant] = await Promise.all([
        requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as Promise<Activity | undefined>,
        sheet.activityParticipantId
          ? requestToPromise(tx.objectStore("activityParticipants").get(sheet.activityParticipantId)) as Promise<ActivityParticipant | undefined>
          : Promise.resolve(undefined),
      ]);
      if (!activity || !["individual_training", "collective_training", "open_training"].includes(activity.type)) {
        throw new Error("La suppression par l'archer est réservée à ses feuilles d'entraînement.");
      }
      if (!participant || participant.activityId !== activity.id || participant.archerProfileId !== archerProfileId) {
        throw new Error("Le rattachement de cette feuille à l'archer n'est pas valide.");
      }
      const shotStore = tx.objectStore("shotRecords");
      const shots = await requestToPromise(shotStore.index("scoreSheetId").getAll(scoreSheetId)) as ShotRecord[];
      for (const shot of shots) await requestToPromise(shotStore.delete(shot.id));
      const personalStore = tx.objectStore("personalActivityRecords");
      const personalCopies = await requestToPromise(personalStore.index("sourceScoreSheetId").getAll(scoreSheetId)) as PersonalActivityRecord[];
      for (const copy of personalCopies) {
        if (copy.archerProfileId === archerProfileId) await requestToPromise(personalStore.delete(copy.id));
      }
      await requestToPromise(sheets.delete(scoreSheetId));
    },
  );
}

export type ArcherAvailableTrainingScoreSheet = {
  sheet: ScoreSheet;
  activityTitle: string;
  courseName: string;
};

/** Feuilles d'entraînement clôturées et accessibles depuis le compte de l'archer. */
export async function listValidatedTrainingScoreSheetsForArcher(archerProfileId: string): Promise<ArcherAvailableTrainingScoreSheet[]> {
  if (!archerProfileId.trim()) return [];
  return withAppTransaction(
    ["activities", "scoreSheets", "activityCourseSnapshots"],
    "readonly",
    async (tx) => {
      const [activities, sheets, snapshots] = await Promise.all([
        requestToPromise(tx.objectStore("activities").getAll()) as Promise<Activity[]>,
        requestToPromise(tx.objectStore("scoreSheets").index("archerProfileId").getAll(archerProfileId)) as Promise<ScoreSheet[]>,
        requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
      ]);
      const trainingActivities = new Map(
        activities
          .filter((activity) => ["individual_training", "collective_training", "open_training"].includes(activity.type))
          .map((activity) => [activity.id, activity]),
      );
      const snapshotById = new Map(snapshots.map((snapshot) => [snapshot.id, snapshot]));
      return sheets
        .filter((sheet) => sheet.status === "completed" && (sheet.markingRole ?? "single") === "single"
          && !sheet.revisionOfScoreSheetId && !sheet.correctionRoundId && trainingActivities.has(sheet.activityId))
        .flatMap((sheet) => {
          const activity = trainingActivities.get(sheet.activityId);
          const snapshot = sheet.courseSnapshotId ? snapshotById.get(sheet.courseSnapshotId) : undefined;
          if (!activity || !snapshot || snapshot.activityId !== activity.id || snapshot.courseId !== sheet.courseId) return [];
          return [{ sheet, activityTitle: activity.title, courseName: snapshot.course.name }];
        })
        .sort((left, right) =>
          (right.sheet.completedAt ?? right.sheet.updatedAt ?? right.sheet.createdAt)
            .localeCompare(left.sheet.completedAt ?? left.sheet.updatedAt ?? left.sheet.createdAt),
        );
    },
  );
}
