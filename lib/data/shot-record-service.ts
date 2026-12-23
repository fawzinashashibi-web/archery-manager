import type { ActivityCourseSnapshot, ScoreSheet, ShotRecord, ShotResult } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import { resolveMaximumShootingUnits, resolveMaximumTotalArrows, resolveSequenceArrowNumber } from "@/lib/data/shooting-configuration";
import { buildTrainingScoringLanes } from "@/lib/data/training-score-calculation";
import { resolveArrowPoints } from "@/lib/data/shooting-configuration";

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
  if (!snapshot) throw new Error("L'instantané du parcours est absent.");
  const target = snapshot.targets.find((item) => item.target.id === shot.targetId);
  if (!target) throw new Error("La cible n'existe pas dans l'instantané figé de la feuille.");
  const validatedTargetCount = sheet.validatedTargetCount ?? (snapshot.course.targetCountValidatedAt ? snapshot.course.validatedTargetCount : undefined);
  if (validatedTargetCount !== undefined) {
    const orderedTargets = snapshot.targets.slice().sort((a, b) =>
      a.target.number.localeCompare(b.target.number, undefined, { numeric: true }),
    );
    if (orderedTargets.findIndex((item) => item.target.id === shot.targetId) >= validatedTargetCount) {
      throw new Error("Cette cible est située au-delà du nombre final validé pour cette feuille.");
    }
  }
  const rulesetSnapshot = snapshot?.rulesetSnapshot;
  const selectedFormat = rulesetSnapshot?.configuration.shootingFormats?.find((item) => item.id === sheet.shootingFormatId);
  if (sheet.shootingFormatId && !selectedFormat) throw new Error("Le format de tir de la feuille est absent de son instantané historique.");
  const targetConfiguration = target.shootingConfigurations.find((item) => item.configuration.shootingFormatId === sheet.shootingFormatId)?.configuration;
  const stopAfterScoringHit = targetConfiguration?.stopAfterScoringHit ?? selectedFormat?.stopAfterScoringHit ?? false;
  if (stopAfterScoringHit) {
    const records = await requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
    const sameTarget = records.filter((record) => record.id !== shot.id && record.targetId === shot.targetId);
    const sequenceOrder = (record: ShotRecord | SaveShotRecordInput): [number, number, number] => {
      const componentOrder = target.components.find((item) => item.component.id === record.targetComponentId)?.component.order ?? 0;
      const positionOrder = target.components.length > 0
        ? target.componentPositions.find((item) => item.targetComponentId === record.targetComponentId && item.targetPositionId === record.targetPositionId)?.order ?? 0
        : target.positions.find((item) => item.id === record.targetPositionId)?.order ?? 0;
      return [componentOrder, positionOrder, record.shotNumber];
    };
    const ordered = [...sameTarget, shot].sort((left, right) => {
      const a = sequenceOrder(left);
      const b = sequenceOrder(right);
      return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
    });
    const firstHitIndex = ordered.findIndex((record) => record.result === "hit" && Boolean(record.hitZoneId));
    if (firstHitIndex >= 0 && ordered.slice(firstHitIndex + 1).length > 0) {
      throw new Error("Le tir doit s'arrêter après le premier impact marquant sur la cible.");
    }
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
  // Chaque voie issue de la configuration historique est un composant de comptabilisation.
  // Le nombre de pas de tir n'intervient jamais dans les quotas ni dans le score.
  const scoringComponents = buildTrainingScoringLanes(target, selectedFormat);
  if (selectedFormat && scoringComponents.length > resolveMaximumShootingUnits(selectedFormat)) {
    throw new Error(`Ce format autorise au maximum ${resolveMaximumShootingUnits(selectedFormat)} composant(s) de comptabilisation par cible.`);
  }
  const scoringComponent = scoringComponents.find((unit) =>
    (unit.componentId ?? "") === (shot.targetComponentId ?? "") &&
    (unit.positionId ?? "") === (shot.targetPositionId ?? "")
  );
  if (!scoringComponent) throw new Error("La flèche doit être associée à un composant de comptabilisation valide.");
  const componentArrowLimits = scoringComponents.map((unit) => unit.arrowsAllowed);
  const scoringComponentIndex = scoringComponents.indexOf(scoringComponent);
  const arrowsAllowed = componentArrowLimits[scoringComponentIndex] ?? 0;
  const totalArrowsAllowed = componentArrowLimits.reduce((total, limit) => total + limit, 0);
  const maxTotalArrows = selectedFormat ? resolveMaximumTotalArrows(selectedFormat) : undefined;
  if (typeof maxTotalArrows === "number" && selectedFormat?.arrowsMode === "fixed" && totalArrowsAllowed !== maxTotalArrows) {
    throw new Error(`La répartition doit prévoir exactement ${maxTotalArrows} flèche(s) pour ce format.`);
  }
  if (typeof maxTotalArrows === "number" && selectedFormat?.arrowsMode === "up_to" && totalArrowsAllowed > maxTotalArrows) {
    throw new Error(`La répartition dépasse le maximum de ${maxTotalArrows} flèche(s) du format.`);
  }
  const scoringShotNumber = resolveSequenceArrowNumber(
    componentArrowLimits.map((arrowsAllowed) => ({ arrowsAllowed })),
    scoringComponentIndex,
    shot.shotNumber,
  );
  if (arrowsAllowed > 0 && shot.shotNumber > arrowsAllowed) {
    throw new Error(`Le format autorise au maximum ${arrowsAllowed} flèche(s) pour ce composant de comptabilisation.`);
  }
  let selectedZone: { id: string; targetTypeId: string; code: string; isSpot?: boolean } | undefined;
  if (shot.hitZoneId) {
    const typeId = shot.targetComponentId
      ? target.components.find((item) => item.component.id === shot.targetComponentId)?.component.targetTypeId
      : target.target.targetTypeId;
    selectedZone = snapshot?.rulesetSnapshot?.configuration.targetZones?.find((zone) => zone.id === shot.hitZoneId && (!typeId || zone.targetTypeId === typeId)) as typeof selectedZone;
    if (!selectedZone) throw new Error("La zone ne correspond pas au type de cible de l'instantané.");
    if (selectedZone.isSpot || selectedZone.code.trim().toLocaleUpperCase("fr") === "SPOT") {
      throw new Error("Le spot est une information séparée et ne peut pas être choisi comme zone de score.");
    }
  }
  if (shot.isSpot) {
    if (shot.result !== "hit" || !shot.hitZoneId || !selectedZone || !snapshot?.rulesetSnapshot) {
      throw new Error("Un spot ne peut être attribué qu'à une flèche ayant obtenu le score maximal.");
    }
    const ruleset = snapshot.rulesetSnapshot;
    const zones = ruleset.configuration.targetZones.filter((zone) =>
      zone.targetTypeId === selectedZone!.targetTypeId && zone.id && !zone.isSpot && zone.code.trim().toLocaleUpperCase("fr") !== "SPOT"
    );
    const pointsForZone = (zoneId: string): number | undefined => {
      try {
        return resolveArrowPoints({
          format: selectedFormat,
          rules: ruleset.configuration.scoringRules.filter((rule) => rule.result === "hit"),
          categoryId: sheet.scoringCategoryId,
          categoryIds: (ruleset.configuration.categories ?? []).map((category) => category.id),
          targetTypeId: selectedZone!.targetTypeId,
          targetZoneId: zoneId,
          shotNumber: scoringShotNumber,
        });
      } catch {
        return undefined;
      }
    };
    const possibleScores = zones.map((zone) => pointsForZone(zone.id!)).filter((points): points is number => typeof points === "number");
    const selectedScore = pointsForZone(shot.hitZoneId);
    const maximumScore = possibleScores.length ? Math.max(...possibleScores) : undefined;
    if (selectedScore === undefined || maximumScore === undefined || maximumScore <= 0 || selectedScore !== maximumScore) {
      throw new Error("Un spot n'est autorisé que sur une zone donnant le score maximal pour cette flèche.");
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
    if (editableTraining && !input.targetId) throw new Error("Chaque flèche d’un entraînement doit être rattachée à une cible du parcours.");
    if (sheet.revisionOfScoreSheetId && (!actorPersonId || actorPersonId !== sheet.recordedByPersonId)) throw new Error("Seul le marqueur responsable peut modifier cette fiche corrigée.");
    if (sheet.status !== "in_progress" && sheet.status !== "incomplete" && !(editableTraining && sheet.status === "completed")) throw new Error("Cette feuille ne peut plus être modifiée.");
    await validateReferences(tx, sheet, input);
    const store = tx.objectStore("shotRecords");
    const existing = await requestToPromise(store.index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
    // Le numéro stocké est local au composant de comptabilisation ; l'écran affiche
    // son rang global dans la séquence de la cible (Flèche 1, 2, 3). Chaque cible recommence à 1.
    const duplicate = existing.find((shot) =>
      shot.id !== input.id &&
      shot.targetId === input.targetId &&
      (shot.targetComponentId ?? "") === (input.targetComponentId ?? "") &&
      (shot.targetPositionId ?? "") === (input.targetPositionId ?? "") &&
      shot.shotNumber === input.shotNumber
    );
    if (duplicate) throw new Error("Ce numéro de flèche existe déjà pour ce composant de comptabilisation.");
    const previous = await requestToPromise(store.get(input.id)) as ShotRecord | undefined;
    if (previous && previous.scoreSheetId !== sheet.id) throw new Error("Un tir ne peut pas être déplacé entre deux feuilles.");
    const now = new Date().toISOString();
    const record: ShotRecord = { ...input, createdAt: previous?.createdAt ?? now, updatedAt: previous ? now : undefined };
    await requestToPromise(store.put(record));
    const updatedSheet: ScoreSheet = {
      ...sheet,
      ...(input.targetId || previous?.targetId ? { validatedTargetIds: (sheet.validatedTargetIds ?? []).filter((id) => id !== input.targetId && id !== previous?.targetId) } : {}),
      updatedAt: now,
    };
    if (activity?.type === "collective_training") {
      delete updatedSheet.validatedTargetCount;
    } else if (sheet.status === "completed" && course?.targetMode === "open") {
      const refreshedShots = [...existing.filter((shot) => shot.id !== record.id), record];
      updatedSheet.validatedTargetCount = new Set(refreshedShots.filter((shot) => shot.result !== "not_shot" && shot.targetId).map((shot) => shot.targetId)).size;
    }
    delete updatedSheet.scoreTotal;
    delete updatedSheet.spotCount;
    delete updatedSheet.targetsShot;
    delete updatedSheet.arrowsShot;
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
    const updatedSheet: ScoreSheet = {
      ...sheet,
      ...(shot.targetId ? { validatedTargetIds: (sheet.validatedTargetIds ?? []).filter((id) => id !== shot.targetId) } : {}),
      updatedAt: new Date().toISOString(),
    };
    if (activity?.type === "collective_training") {
      delete updatedSheet.validatedTargetCount;
    } else if (sheet.status === "completed" && course?.targetMode === "open") {
      const remainingShots = await requestToPromise(store.index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
      updatedSheet.validatedTargetCount = new Set(remainingShots.filter((entry) => entry.result !== "not_shot" && entry.targetId).map((entry) => entry.targetId)).size;
    }
    delete updatedSheet.scoreTotal;
    delete updatedSheet.spotCount;
    delete updatedSheet.targetsShot;
    delete updatedSheet.arrowsShot;
    await requestToPromise(tx.objectStore("scoreSheets").put(updatedSheet));
  });
}
