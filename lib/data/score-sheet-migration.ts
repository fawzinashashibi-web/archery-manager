import type { ActivityCourse, ActivityCourseSnapshot, ActivityParticipant, ScoreSheet, ShotRecord, ShotResult } from "@/lib/models";
import type { DatabaseMetadataRecord } from "@/lib/data/database-schema";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";

const LEGACY_KEY = "archery-manager-score-sheets";
const MARKER_KEY = "score-sheets-local-storage-to-indexeddb-v1";

export type ScoreSheetMigrationSummary = {
  status: "imported" | "already_migrated" | "no_source" | "incomplete";
  importedSheets: number;
  importedShots: number;
  skippedSheets: number;
  skippedShots: number;
  alreadyImportedSheets: number;
  alreadyImportedShots: number;
  conflictingSheets: number;
  conflictingShots: number;
  invalidRelations: number;
  unresolvedSheets: number;
  unresolvedShots: number;
  issues: string[];
  sourceHash?: string;
};

type LegacyEntry = {
  id?: unknown; targetId?: unknown; componentIndex?: unknown; targetPositionId?: unknown;
  shotNumber?: unknown; result?: unknown; hitZoneId?: unknown; spot?: unknown; isSpot?: unknown;
  updatedAt?: unknown; createdAt?: unknown; notes?: unknown;
};
type LegacySheet = Record<string, unknown> & { scoreEntries?: unknown };

function empty(issue: string): ScoreSheetMigrationSummary {
  return { status: "no_source", importedSheets: 0, importedShots: 0, skippedSheets: 0, skippedShots: 0, alreadyImportedSheets: 0, alreadyImportedShots: 0, conflictingSheets: 0, conflictingShots: 0, invalidRelations: 0, unresolvedSheets: 0, unresolvedShots: 0, issues: [issue] };
}

function isRecord(value: unknown): value is Record<string, unknown> { return typeof value === "object" && value !== null && !Array.isArray(value); }
function string(value: unknown): string | undefined { return typeof value === "string" && value.trim() ? value : undefined; }
function status(value: unknown): ScoreSheet["status"] {
  const statuses: ScoreSheet["status"][] = ["in_progress", "completed", "incomplete", "submitted", "verified", "validated", "disputed", "corrected"];
  return statuses.includes(value as ScoreSheet["status"]) ? value as ScoreSheet["status"] : "in_progress";
}
function legacyId(row: LegacySheet, index: number): string {
  return string(row.id) ?? `legacy-score-sheet-${encodeURIComponent(string(row.activityId) ?? "unknown")}-${encodeURIComponent(string(row.courseId) ?? "unknown")}-${index}`;
}
function toShotResult(value: unknown): ShotResult | undefined {
  if (value === "hit" || value === "miss" || value === "not_shot") return value;
  return undefined;
}

async function hashSource(raw: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Import transactionnel de la valeur LocalStorage actuelle. La clé source n'est jamais écrite ni supprimée. */
export async function migrateLegacyScoreSheets(): Promise<ScoreSheetMigrationSummary> {
  if (typeof window === "undefined") return empty("Migration disponible uniquement dans le navigateur.");
  const raw = window.localStorage.getItem(LEGACY_KEY);
  if (raw === null) return empty("La clé LocalStorage actuelle est absente.");
  const sourceHash = await hashSource(raw);
  let parsed: unknown;
  try { parsed = JSON.parse(raw) as unknown; } catch { throw new Error("La clé historique des feuilles ne contient pas un JSON valide."); }
  if (!Array.isArray(parsed)) throw new Error("La clé historique des feuilles ne contient pas une liste.");
  const legacyRows = parsed.filter(isRecord) as LegacySheet[];

  return withAppTransaction(["metadata", "scoreSheets", "shotRecords", "activities", "activityParticipants", "activityCourses", "activityCourseSnapshots", "activityRulesetSnapshots"], "readwrite", async (tx) => {
    const metadata = tx.objectStore("metadata");
    const marker = await requestToPromise(metadata.get(MARKER_KEY)) as DatabaseMetadataRecord | undefined;
    const markerValue = marker?.value as Partial<ScoreSheetMigrationSummary> | undefined;
    if (markerValue?.sourceHash === sourceHash) return { ...(markerValue as Omit<ScoreSheetMigrationSummary, "status">), status: "already_migrated" };
    const summary: ScoreSheetMigrationSummary = { status: "imported", importedSheets: 0, importedShots: 0, skippedSheets: 0, skippedShots: 0, alreadyImportedSheets: 0, alreadyImportedShots: 0, conflictingSheets: 0, conflictingShots: 0, invalidRelations: 0, unresolvedSheets: 0, unresolvedShots: 0, issues: [], sourceHash };
    const now = new Date().toISOString();
    const sheetsStore = tx.objectStore("scoreSheets");
    const shotsStore = tx.objectStore("shotRecords");
    const participantsStore = tx.objectStore("activityParticipants");
    const coursesStore = tx.objectStore("activityCourses");
    const snapshotsStore = tx.objectStore("activityCourseSnapshots");
    const activitiesStore = tx.objectStore("activities");
    const rulesSnapshotsStore = tx.objectStore("activityRulesetSnapshots");

    for (let rowIndex = 0; rowIndex < legacyRows.length; rowIndex++) {
      const row = legacyRows[rowIndex];
      const id = legacyId(row, rowIndex);
      const activityId = string(row.activityId);
      const courseId = string(row.courseId);
      if (!activityId || !courseId) {
        summary.unresolvedSheets++;
        summary.issues.push(`${id}: activityId ou courseId absent.`);
        continue;
      }
      const course = await requestToPromise(coursesStore.get(courseId)) as ActivityCourse | undefined;
      const activity = await requestToPromise(activitiesStore.get(activityId));
      if (!activity || !course || course.activityId !== activityId) { summary.invalidRelations++; summary.unresolvedSheets++; summary.issues.push(`${id}: activité/parcours absent ou incohérent.`); continue; }
      let participantId = string(row.activityParticipantId);
      if (!participantId) {
        const participants = await requestToPromise(participantsStore.index("activityId").getAll(activityId)) as ActivityParticipant[];
        const profileId = string(row.archerProfileId);
        const identity = isRecord(row.archerIdentity) ? row.archerIdentity : undefined;
        const matches = participants.filter((participant) => profileId ? participant.archerProfileId === profileId : Boolean(identity && (participant.visitorIdentity?.firstName === identity.firstName) && (participant.visitorIdentity?.lastName === identity.lastName)));
        if (matches.length === 1) participantId = matches[0].id;
        else if (matches.length > 1) {
          summary.unresolvedSheets++;
          summary.issues.push(`${id}: participant ambigu, feuille non importée.`);
          continue;
        }
      }
      const existing = await requestToPromise(sheetsStore.get(id)) as ScoreSheet | undefined;
      const identityObject = isRecord(row.archerIdentity) ? row.archerIdentity : undefined;
      const identity = identityObject && string(identityObject.firstName) && string(identityObject.lastName)
        ? { firstName: string(identityObject.firstName)!, lastName: string(identityObject.lastName)!, birthDate: string(identityObject.birthDate) }
        : undefined;
      const participant = participantId ? await requestToPromise(participantsStore.get(participantId)) as ActivityParticipant | undefined : undefined;
      if (!participant || participant.activityId !== activityId) { summary.invalidRelations++; summary.unresolvedSheets++; summary.issues.push(`${id}: participant absent ou rattaché à une autre activité.`); continue; }
      const participantIdentity = participant?.identitySnapshot ?? participant?.visitorIdentity;
      const archerProfileId = string(row.archerProfileId) ?? participant?.archerProfileId;
      const historicalIdentity = identity ?? (participantIdentity ? { firstName: participantIdentity.firstName, lastName: participantIdentity.lastName, birthDate: participantIdentity.birthDate } : undefined);
      if (!existing && !archerProfileId && !historicalIdentity) {
        summary.unresolvedSheets++;
        summary.issues.push(`${id}: identité du participant introuvable, feuille non importée.`);
        continue;
      }
      const courseSnapshotId = string(row.courseSnapshotId);
      const courseSnapshot = courseSnapshotId ? await requestToPromise(snapshotsStore.get(courseSnapshotId)) as ActivityCourseSnapshot | undefined : undefined;
      if (!courseSnapshotId || !courseSnapshot || courseSnapshot.activityId !== activityId || courseSnapshot.courseId !== courseId) { summary.invalidRelations++; summary.unresolvedSheets++; summary.issues.push(`${id}: snapshot historique de parcours absent ou incohérent.`); continue; }
      const rulesetSnapshotId = string(row.rulesetSnapshotId) ?? courseSnapshot.rulesetSnapshot?.id;
      const rulesetSnapshot = rulesetSnapshotId ? await requestToPromise(rulesSnapshotsStore.get(rulesetSnapshotId)) as import("@/lib/models").ActivityRulesetSnapshot | undefined : undefined;
      if (!rulesetSnapshot || rulesetSnapshot.courseId !== courseId || courseSnapshot.rulesetSnapshot?.id !== rulesetSnapshot.id) { summary.invalidRelations++; summary.unresolvedSheets++; summary.issues.push(`${id}: snapshot historique de règlement absent ou incohérent.`); continue; }
      // Les références de calcul doivent provenir de la feuille ou de son snapshot immuable.
      // Le parcours courant est mutable et ne constitue jamais une preuve historique.
      const shootingFormatId = string(row.shootingFormatId) ?? string(courseSnapshot.course.shootingFormatId);
      const scoringCategoryId = string(row.scoringCategoryId) ?? string(courseSnapshot.course.scoringCategoryId);
      if (!shootingFormatId || !scoringCategoryId || !(rulesetSnapshot.configuration.shootingFormats ?? []).some((format) => format.id === shootingFormatId) || !(rulesetSnapshot.configuration.categories ?? []).some((category) => category.id === scoringCategoryId)) { summary.invalidRelations++; summary.unresolvedSheets++; summary.issues.push(`${id}: format ou catégorie absent du snapshot historique.`); continue; }
      const sheet = {
        id, kind: "entry", markingRole: "single",
        entryKey: participantId && courseId ? `${activityId}:${courseId}:${participantId}:single` : undefined,
        activityId, courseId, activityParticipantId: participantId,
        ...(archerProfileId ? { archerProfileId } : {}), ...(historicalIdentity ? { archerIdentity: historicalIdentity } : {}),
        courseSnapshotId, rulesetSnapshotId, shootingFormatId,
        scoringCategoryId,
        status: status(row.status), recordedByPersonId: string(row.recordedByPersonId),
        createdAt: string(row.createdAt) ?? now, updatedAt: string(row.updatedAt), completedAt: string(row.completedAt),
        submittedAt: string(row.submittedAt), verifiedAt: string(row.verifiedAt), validatedAt: string(row.validatedAt),
      } as ScoreSheet;
      const importSheet = !existing;
      if (existing) {
        const fields: (keyof ScoreSheet)[] = ["activityId", "courseId", "activityParticipantId", "courseSnapshotId", "rulesetSnapshotId", "shootingFormatId", "scoringCategoryId", "archerProfileId"];
        const sameIdentity = JSON.stringify(existing.archerIdentity ?? null) === JSON.stringify(sheet.archerIdentity ?? null);
        if (fields.some((field) => existing[field] !== sheet[field]) || !sameIdentity) { summary.conflictingSheets++; summary.unresolvedSheets++; summary.issues.push(`${id}: collision avec une feuille IndexedDB différente.`); continue; }
        summary.alreadyImportedSheets++; summary.skippedSheets++;
      } else {
        const duplicateKey = sheet.entryKey ? await requestToPromise(sheetsStore.index("entryKey").get(sheet.entryKey)) as ScoreSheet | undefined : undefined;
        if (duplicateKey) {
          sheet.entryKey = undefined;
          summary.conflictingSheets++; summary.unresolvedSheets++; summary.issues.push(`${id}: clé participant/parcours déjà utilisée.`); continue;
        }
        if (importSheet) { await requestToPromise(sheetsStore.add(sheet)); summary.importedSheets++; }
      }
      if (row.scoreEntries === undefined) continue;
      if (!Array.isArray(row.scoreEntries)) {
        summary.unresolvedShots++;
        summary.issues.push(`${id}: scoreEntries n'est pas une liste.`);
        continue;
      }
      for (let shotIndex = 0; shotIndex < row.scoreEntries.length; shotIndex++) {
        const value = row.scoreEntries[shotIndex];
        if (!isRecord(value)) { summary.unresolvedShots++; summary.issues.push(`${id}: tir ${shotIndex + 1} invalide.`); continue; }
        const entry = value as LegacyEntry;
        const shotId = string(entry.id) ?? `${id}:shot:${shotIndex + 1}`;
        const result = toShotResult(entry.result);
        if (!result) { summary.unresolvedShots++; summary.issues.push(`${id}: tir ${shotIndex + 1} avec résultat non reconnu.`); continue; }
        const targetId = string(entry.targetId);
        let targetComponentId: string | undefined = string((entry as LegacyEntry & { targetComponentId?: unknown }).targetComponentId);
        let componentIndex: number | undefined;
        const target = targetId ? courseSnapshot.targets.find((item) => item.target.id === targetId) : undefined;
        let componentUnresolved = false;
        if (targetId && !target) { summary.invalidRelations++; summary.unresolvedShots++; summary.issues.push(`${id}: cible absente du snapshot pour le tir ${shotIndex + 1}.`); continue; }
        if (targetComponentId && !target?.components.some((item) => item.component.id === targetComponentId)) { summary.invalidRelations++; summary.unresolvedShots++; summary.issues.push(`${id}: composant absent de la cible historique pour le tir ${shotIndex + 1}.`); continue; }
        if (typeof entry.componentIndex === "number" && Number.isInteger(entry.componentIndex)) {
          const legacyComponentIndex = entry.componentIndex;
          const matches = target?.components.filter((item) => item.component.order === legacyComponentIndex + 1) ?? [];
          if (matches.length === 1) { if (!targetComponentId) targetComponentId = matches[0].component.id; componentIndex = entry.componentIndex; }
          else {
            componentIndex = entry.componentIndex;
            componentUnresolved = true;
            summary.issues.push(`${id}: componentIndex ${entry.componentIndex} du tir ${shotIndex + 1} conservé sans identifiant de composant non ambigu.`);
          }
        }
        const previousShot = await requestToPromise(shotsStore.get(shotId)) as ShotRecord | undefined;
        if (previousShot) {
          const same = previousShot.scoreSheetId === id && previousShot.targetId === targetId && previousShot.shotNumber === (typeof entry.shotNumber === "number" && Number.isInteger(entry.shotNumber) && entry.shotNumber > 0 ? entry.shotNumber : shotIndex + 1) && previousShot.result === result && previousShot.isSpot === (entry.isSpot === true || entry.spot === true) && previousShot.componentIndex === componentIndex && (previousShot.targetComponentId === targetComponentId || (!previousShot.targetComponentId && Boolean(targetComponentId))) && previousShot.targetPositionId === string(entry.targetPositionId) && previousShot.hitZoneId === string(entry.hitZoneId) && previousShot.notes === string(entry.notes);
          if (!same) { summary.conflictingShots++; summary.unresolvedShots++; summary.issues.push(`${id}: collision sur le tir ${shotId}.`); continue; }
          if (!previousShot.targetComponentId && targetComponentId) await requestToPromise(shotsStore.put({ ...previousShot, targetComponentId }));
          if (!previousShot.targetComponentId && !targetComponentId && componentIndex !== undefined) { summary.unresolvedShots++; summary.issues.push(`${id}: tir ${shotId} toujours non résolu.`); }
          else summary.alreadyImportedShots++;
          summary.skippedShots++; continue;
        }
        const shot: ShotRecord = {
          id: shotId, scoreSheetId: id, shotNumber: typeof entry.shotNumber === "number" && Number.isInteger(entry.shotNumber) && entry.shotNumber > 0 ? entry.shotNumber : shotIndex + 1,
          targetId, targetComponentId, targetPositionId: string(entry.targetPositionId), hitZoneId: string(entry.hitZoneId), result,
          isSpot: entry.isSpot === true || entry.spot === true, componentIndex,
          notes: string(entry.notes), createdAt: string(entry.createdAt) ?? string(entry.updatedAt) ?? now,
          updatedAt: string(entry.updatedAt),
        };
        if (componentUnresolved) summary.unresolvedShots++;
        await requestToPromise(shotsStore.add(shot));
        summary.importedShots++;
      }
    }
    if (summary.unresolvedSheets || summary.unresolvedShots || summary.conflictingSheets || summary.conflictingShots || summary.invalidRelations) {
      summary.status = "incomplete";
      return summary;
    }
    if (window.localStorage.getItem(LEGACY_KEY) !== raw) {
      summary.status = "incomplete";
      summary.issues.push("La source LocalStorage a changé pendant l'import ; relancez la migration.");
      return summary;
    }
    await requestToPromise(metadata.put({ key: MARKER_KEY, value: summary, updatedAt: now }));
    return summary;
  });
}
