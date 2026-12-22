import type { ActivityCourseSnapshot, ScoreSheet, ShotRecord, ShotResult } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";

export type SaveShotRecordInput = Omit<ShotRecord, "createdAt" | "updatedAt">;

async function validateReferences(tx: IDBTransaction, sheet: ScoreSheet, shot: SaveShotRecordInput): Promise<void> {
  if (shot.scoreSheetId !== sheet.id) throw new Error("Le tir ne correspond pas à la feuille.");
  if (!Number.isInteger(shot.shotNumber) || shot.shotNumber < 1) throw new Error("Le numéro de flèche doit être un entier positif.");
  if (shot.result === "not_shot" && shot.hitZoneId) throw new Error("Une flèche non tirée ne peut pas avoir de zone d'impact.");
  if (shot.result === "miss" && shot.hitZoneId) throw new Error("Une flèche manquée ne peut pas avoir de zone touchée.");
  if (shot.isSpot && shot.result !== "hit") throw new Error("Un spot doit correspondre à un impact.");
  if (!shot.targetId && (shot.targetComponentId || shot.targetPositionId)) throw new Error("Composant et position exigent une cible.");
  if (!shot.targetId) {
    if (shot.isSpot) throw new Error("Un spot doit être associé à une cible.");
    return;
  }
  const snapshot = await requestToPromise(tx.objectStore("activityCourseSnapshots").get(sheet.courseSnapshotId!)) as ActivityCourseSnapshot | undefined;
  const target = snapshot?.targets.find((item) => item.target.id === shot.targetId);
  if (!target) throw new Error("La cible n'existe pas dans l'instantané figé de la feuille.");
  const rulesetSnapshot = snapshot?.rulesetSnapshot;
  const selectedFormat = rulesetSnapshot?.configuration.shootingFormats?.find((item) => item.id === sheet.shootingFormatId);
  if (sheet.shootingFormatId && !selectedFormat) throw new Error("Le format de tir de la feuille est absent de son instantané historique.");
  const maxComponents = selectedFormat?.additionalRules?.maxComponents;
  const componentCount = target.components.length || 1;
  if (typeof maxComponents === "number" && componentCount > maxComponents) {
    throw new Error(`Ce format autorise au maximum ${maxComponents} composant(s) par cible.`);
  }
  const targetConfiguration = target.shootingConfigurations.find((item) => item.configuration.shootingFormatId === sheet.shootingFormatId)?.configuration;
  const stopAfterScoringHit = targetConfiguration?.stopAfterScoringHit ?? selectedFormat?.stopAfterScoringHit ?? false;
  if (stopAfterScoringHit) {
    const records = await requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
    const sameShootingUnit = records.filter((record) =>
      record.id !== shot.id && record.targetId === shot.targetId &&
      (target.components.length > 0
        ? (record.targetComponentId ?? "") === (shot.targetComponentId ?? "")
        : true)
    );
    const positionOrder = (positionId?: string): number => {
      if (!positionId) return 0;
      if (target.components.length > 0) {
        return target.componentPositions.find((item) => item.targetComponentId === shot.targetComponentId && item.targetPositionId === positionId)?.order ?? 0;
      }
      return target.positions.find((item) => item.id === positionId)?.order ?? 0;
    };
    const ordered = [...sameShootingUnit, shot].sort((left, right) =>
      positionOrder(left.targetPositionId) - positionOrder(right.targetPositionId) || left.shotNumber - right.shotNumber
    );
    const firstHitIndex = ordered.findIndex((record) => record.result === "hit" && Boolean(record.hitZoneId));
    if (firstHitIndex >= 0 && ordered.slice(firstHitIndex + 1).length > 0) {
      throw new Error("Le tir doit s'arrêter après le premier impact marquant sur cette composante.");
    }
  }
  const componentPosition = shot.targetComponentId && shot.targetPositionId
    ? target.componentPositions.find((item) => item.targetComponentId === shot.targetComponentId && item.targetPositionId === shot.targetPositionId)
    : undefined;
  const arrowsAllowed = componentPosition?.arrowsAllowed
    ?? targetConfiguration?.arrowsAllowed
    ?? selectedFormat?.arrowsPerShootingUnit;
  if (arrowsAllowed !== undefined && shot.shotNumber > arrowsAllowed) {
    throw new Error(`Le format autorise au maximum ${arrowsAllowed} flèche(s) pour cet élément de cible.`);
  }
  if (shot.isSpot && target.components.length > 0 && !shot.targetComponentId) {
    throw new Error("Un spot sur une cible composée doit être associé à un composant physique.");
  }
  if (target.components.length > 0 && !shot.targetComponentId) throw new Error("Une cible composée exige de sélectionner un composant physique pour chaque flèche.");
  if (shot.targetComponentId && !target.components.some((item) => item.component.id === shot.targetComponentId)) throw new Error("Le composant ne correspond pas à la cible de l'instantané.");
  if (shot.targetPositionId && !target.positions.some((item) => item.id === shot.targetPositionId)) throw new Error("La position ne correspond pas à la cible de l'instantané.");
  if (shot.targetComponentId && shot.targetPositionId && !target.componentPositions.some((item) => item.targetComponentId === shot.targetComponentId && item.targetPositionId === shot.targetPositionId)) {
    throw new Error("Cette position n'est pas associée au composant sélectionné.");
  }
  if (shot.targetPositionId && target.components.length > 0 && !shot.targetComponentId) throw new Error("Une position de cible composée exige un composant physique.");
  let selectedZone: { id: string; targetTypeId: string; isSpot?: boolean } | undefined;
  if (shot.hitZoneId) {
    const typeId = shot.targetComponentId
      ? target.components.find((item) => item.component.id === shot.targetComponentId)?.component.targetTypeId
      : target.target.targetTypeId;
    selectedZone = snapshot?.rulesetSnapshot?.configuration.targetZones?.find((zone) => zone.id === shot.hitZoneId && (!typeId || zone.targetTypeId === typeId)) as typeof selectedZone;
    if (!selectedZone) throw new Error("La zone ne correspond pas au type de cible de l'instantané.");
  }
  if (shot.isSpot) {
    if (shot.result !== "hit" || !shot.hitZoneId || !selectedZone || !snapshot?.rulesetSnapshot) {
      throw new Error("Un spot ne peut être attribué qu'à une flèche ayant obtenu le score maximal.");
    }
    const ruleset = snapshot.rulesetSnapshot;
    const zones = ruleset.configuration.targetZones.filter((zone) => zone.targetTypeId === selectedZone!.targetTypeId && zone.id);
    const pointsForZone = (zoneId: string): number | undefined => {
      const override = selectedFormat?.arrowScoringOverrides?.find((item) => item.shotNumber === shot.shotNumber && item.targetZoneId === zoneId);
      if (override) return override.points;
      const matching = ruleset.configuration.scoringRules.filter((rule) =>
        rule.categoryId === sheet.scoringCategoryId &&
        rule.targetTypeId === selectedZone!.targetTypeId &&
        rule.targetZoneId === zoneId &&
        rule.result === "hit"
      );
      return matching.find((rule) => rule.shotNumber === shot.shotNumber)?.points
        ?? matching.find((rule) => rule.shotNumber === undefined)?.points;
    };
    const possibleScores = zones.map((zone) => pointsForZone(zone.id!)).filter((points): points is number => typeof points === "number");
    const selectedScore = pointsForZone(shot.hitZoneId);
    const maximumScore = possibleScores.length ? Math.max(...possibleScores) : undefined;
    if (selectedScore === undefined || maximumScore === undefined || maximumScore <= 0 || selectedScore !== maximumScore) {
      throw new Error("Un spot n'est autorisé que sur une zone donnant le score maximal pour cette flèche.");
    }
    // Un seul spot par composant physique, toutes positions et toutes flèches confondues.
    const records = await requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
    const anotherSpotOnComponent = records.some((record) =>
      record.id !== shot.id &&
      record.isSpot &&
      record.targetId === shot.targetId &&
      (record.targetComponentId ?? "") === (shot.targetComponentId ?? "")
    );
    if (anotherSpotOnComponent) {
      throw new Error("Un seul spot peut être validé par composant.");
    }
  }
}

function validateResult(result: ShotResult): void {
  if (result !== "hit" && result !== "miss" && result !== "not_shot") throw new Error("Résultat de flèche invalide.");
}

export async function saveShotRecord(input: SaveShotRecordInput, actorPersonId?: string): Promise<ShotRecord> {
  validateResult(input.result);
  return withAppTransaction(["activities", "activityCourses", "scoreSheets", "shotRecords", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const sheets = tx.objectStore("scoreSheets");
    const sheet = await requestToPromise(sheets.get(input.scoreSheetId)) as ScoreSheet | undefined;
    if (!sheet) throw new Error("Feuille de saisie introuvable.");
    const [activity, course] = await Promise.all([
      requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as Promise<import("@/lib/models").Activity | undefined>,
      requestToPromise(tx.objectStore("activityCourses").get(sheet.courseId)) as Promise<import("@/lib/models").ActivityCourse | undefined>,
    ]);
    if (activity?.scoringEnabled === false) throw new Error("La saisie des scores est désactivée pour cette activité.");
    const editableTraining = Boolean(activity && ["individual_training", "collective_training", "open_training"].includes(activity.type) && sheet.markingRole === "single");
    if (sheet.revisionOfScoreSheetId && (!actorPersonId || actorPersonId !== sheet.recordedByPersonId)) throw new Error("Seul le marqueur responsable peut modifier cette fiche corrigée.");
    if (sheet.status !== "in_progress" && sheet.status !== "incomplete" && !(editableTraining && sheet.status === "completed")) throw new Error("Cette feuille ne peut plus être modifiée.");
    await validateReferences(tx, sheet, input);
    const store = tx.objectStore("shotRecords");
    const existing = await requestToPromise(store.index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
    // Le numéro de flèche est local à une cible (et à son élément physique),
    // pas global à toute la feuille : chaque cible recommence à la flèche 1.
    const duplicate = existing.find((shot) =>
      shot.id !== input.id &&
      shot.targetId === input.targetId &&
      (shot.targetComponentId ?? "") === (input.targetComponentId ?? "") &&
      (shot.targetPositionId ?? "") === (input.targetPositionId ?? "") &&
      shot.shotNumber === input.shotNumber
    );
    if (duplicate) throw new Error("Ce numéro de flèche existe déjà pour cette cible et cet élément.");
    const previous = await requestToPromise(store.get(input.id)) as ShotRecord | undefined;
    if (previous && previous.scoreSheetId !== sheet.id) throw new Error("Un tir ne peut pas être déplacé entre deux feuilles.");
    const now = new Date().toISOString();
    const record: ShotRecord = { ...input, createdAt: previous?.createdAt ?? now, updatedAt: previous ? now : undefined };
    await requestToPromise(store.put(record));
    const updatedSheet: ScoreSheet = { ...sheet, updatedAt: now };
    if (activity?.type === "collective_training") {
      delete updatedSheet.validatedTargetCount;
    } else if (sheet.status === "completed" && course?.targetMode === "open") {
      const refreshedShots = [...existing.filter((shot) => shot.id !== record.id), record];
      updatedSheet.validatedTargetCount = new Set(refreshedShots.map((shot) => shot.targetId)).size;
    }
    delete updatedSheet.scoreTotal;
    delete updatedSheet.spotCount;
    await requestToPromise(sheets.put(updatedSheet));
    return record;
  });
}

export async function getShotRecord(id: string): Promise<ShotRecord | undefined> {
  return withAppTransaction(["shotRecords"], "readonly", (tx) => requestToPromise(tx.objectStore("shotRecords").get(id)) as Promise<ShotRecord | undefined>);
}

export async function listShotRecords(scoreSheetId: string): Promise<ShotRecord[]> {
  return withAppTransaction(["shotRecords"], "readonly", async (tx) => {
    const records = await requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(scoreSheetId)) as ShotRecord[];
    return records.sort((a, b) => a.shotNumber - b.shotNumber);
  });
}

export async function deleteShotRecord(id: string): Promise<void> {
  return withAppTransaction(["activities", "activityCourses", "scoreSheets", "shotRecords"], "readwrite", async (tx) => {
    const store = tx.objectStore("shotRecords");
    const shot = await requestToPromise(store.get(id)) as ShotRecord | undefined;
    if (!shot) return;
    const sheet = await requestToPromise(tx.objectStore("scoreSheets").get(shot.scoreSheetId)) as ScoreSheet | undefined;
    const [activity, course] = sheet ? await Promise.all([
      requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as Promise<import("@/lib/models").Activity | undefined>,
      requestToPromise(tx.objectStore("activityCourses").get(sheet.courseId)) as Promise<import("@/lib/models").ActivityCourse | undefined>,
    ]) : [undefined, undefined];
    if (activity?.scoringEnabled === false) throw new Error("La saisie des scores est désactivée pour cette activité.");
    const editableTraining = Boolean(activity && ["individual_training", "collective_training", "open_training"].includes(activity.type) && sheet?.markingRole === "single");
    if (!sheet || (sheet.status !== "in_progress" && sheet.status !== "incomplete" && !(editableTraining && sheet.status === "completed"))) throw new Error("Cette feuille ne peut plus être modifiée.");
    await requestToPromise(store.delete(id));
    const updatedSheet: ScoreSheet = { ...sheet, updatedAt: new Date().toISOString() };
    if (activity?.type === "collective_training") {
      delete updatedSheet.validatedTargetCount;
    } else if (sheet.status === "completed" && course?.targetMode === "open") {
      const remainingShots = await requestToPromise(store.index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
      updatedSheet.validatedTargetCount = new Set(remainingShots.map((entry) => entry.targetId)).size;
    }
    delete updatedSheet.scoreTotal;
    delete updatedSheet.spotCount;
    await requestToPromise(tx.objectStore("scoreSheets").put(updatedSheet));
  });
}
