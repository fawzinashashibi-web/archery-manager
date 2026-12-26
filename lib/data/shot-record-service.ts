import type { ActivityCourseSnapshot, ScoreSheet, ShotRecord, ShotResult } from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import { resolveMaximumShootingUnits, resolveMaximumTotalArrows, resolveSequenceArrowNumber } from "@/lib/data/shooting-configuration";
import { buildTrainingScoringLanes } from "@/lib/data/training-score-calculation";
import { resolveArrowPoints } from "@/lib/data/shooting-configuration";
import { getTrainingScoreFormatKind } from "@/lib/data/training-score-options";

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
  const formatKind = getTrainingScoreFormatKind(selectedFormat, rulesetSnapshot?.rulesetName);
  const stopAfterScoringHit = targetConfiguration?.stopAfterScoringHit ?? selectedFormat?.stopAfterScoringHit ?? false;
  // Animal Round permits correcting the scoring arrow rank at any time.
  if (stopAfterScoringHit && formatKind !== "animal_round") {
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
    const zoneCode = selectedZone.code.trim().toLocaleUpperCase("fr").replace(/[\\s-]+/g, "_");
    if (formatKind === "animal_round" && !["KILL", "WOUND"].includes(zoneCode)) {
      throw new Error("Animal Round autorise uniquement les zones Kill et Wound ; Miss est enregistré séparément.");
    }
    if (formatKind === "two_shoot" && !["VITAL_KILL", "TWO_KILL", "KILL", "WOUNDED", "WOUND"].includes(zoneCode)) {
      throw new Error("Two-shoot autorise uniquement Vital kill, Kill et Wound ; Miss est enregistré séparément.");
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
  return withAppTransaction(["activities", "scoreSheets", "shotRecords", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const sheets = tx.objectStore("scoreSheets");
    const sheet = await requestToPromise(sheets.get(input.scoreSheetId)) as ScoreSheet | undefined;
    if (!sheet) throw new Error("Feuille de saisie introuvable.");
    const activity = await requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as import("@/lib/models").Activity | undefined;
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

    // Animal Round: selecting any of the three arrows makes the other two Miss (0).
    // Keep the three writes in this transaction so they cannot become inconsistent.
    if (input.targetId) {
      const snapshot = await requestToPromise(tx.objectStore("activityCourseSnapshots").get(sheet.courseSnapshotId!)) as ActivityCourseSnapshot | undefined;
      const selectedFormat = snapshot?.rulesetSnapshot?.configuration.shootingFormats?.find((item) => item.id === sheet.shootingFormatId);
      const animalRound = getTrainingScoreFormatKind(selectedFormat, snapshot?.rulesetSnapshot?.rulesetName) === "animal_round";
      const target = snapshot?.targets.find((item) => item.target.id === input.targetId);
      const scoringLanes = target ? buildTrainingScoringLanes(target, selectedFormat) : [];
      const selectedLaneIndex = scoringLanes.findIndex((unit) =>
        (unit.componentId ?? "") === (input.targetComponentId ?? "") &&
        (unit.positionId ?? "") === (input.targetPositionId ?? "")
      );
      const totalTargetArrows = scoringLanes.reduce((total, unit) => total + unit.arrowsAllowed, 0);
      if (animalRound && selectedLaneIndex >= 0 && totalTargetArrows === 3) {
        const selectedSequenceNumber = resolveSequenceArrowNumber(scoringLanes, selectedLaneIndex, input.shotNumber);
        const targetRecords = existing.filter((shot) => shot.targetId === input.targetId);
        for (let laneIndex = 0; laneIndex < scoringLanes.length; laneIndex += 1) {
          const lane = scoringLanes[laneIndex];
          for (let shotNumber = 1; shotNumber <= lane.arrowsAllowed; shotNumber += 1) {
            const sequenceNumber = resolveSequenceArrowNumber(scoringLanes, laneIndex, shotNumber);
            if (sequenceNumber === selectedSequenceNumber) continue;
            const oldMiss = targetRecords.find((shot) =>
              (shot.targetComponentId ?? "") === (lane.componentId ?? "") &&
              (shot.targetPositionId ?? "") === (lane.positionId ?? "") &&
              shot.shotNumber === shotNumber
            );
            const missRecord: ShotRecord = {
              id: oldMiss?.id ?? createCompatibleId(),
              scoreSheetId: sheet.id,
              shotNumber,
              targetId: input.targetId,
              targetComponentId: lane.componentId,
              targetPositionId: lane.positionId,
              result: "miss",
              isSpot: false,
              createdAt: oldMiss?.createdAt ?? now,
              updatedAt: oldMiss ? now : undefined,
            };
            await requestToPromise(store.put(missRecord));
          }
        }
      }
    }

    const updatedSheet: ScoreSheet = {
      ...sheet,
      ...(input.targetId || previous?.targetId ? { validatedTargetIds: (sheet.validatedTargetIds ?? []).filter((id) => id !== input.targetId && id !== previous?.targetId) } : {}),
      updatedAt: now,
    };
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
  return withAppTransaction(["activities", "scoreSheets", "shotRecords"], "readwrite", async (tx) => {
    const store = tx.objectStore("shotRecords");
    const shot = await requestToPromise(store.get(id)) as ShotRecord | undefined;
    if (!shot) return;
    const sheet = await requestToPromise(tx.objectStore("scoreSheets").get(shot.scoreSheetId)) as ScoreSheet | undefined;
    const activity = sheet
      ? await requestToPromise(tx.objectStore("activities").get(sheet.activityId)) as import("@/lib/models").Activity | undefined
      : undefined;
    if (activity?.scoringEnabled === false) throw new Error("La saisie des scores est désactivée pour cette activité.");
    const editableTraining = Boolean(activity && ["individual_training", "collective_training", "open_training"].includes(activity.type) && sheet?.markingRole === "single");
    if (!sheet || (sheet.status !== "in_progress" && sheet.status !== "incomplete" && !(editableTraining && sheet.status === "completed"))) throw new Error("Cette feuille ne peut plus être modifiée.");
    await requestToPromise(store.delete(id));
    const updatedSheet: ScoreSheet = {
      ...sheet,
      ...(shot.targetId ? { validatedTargetIds: (sheet.validatedTargetIds ?? []).filter((id) => id !== shot.targetId) } : {}),
      updatedAt: new Date().toISOString(),
    };
    delete updatedSheet.scoreTotal;
    delete updatedSheet.spotCount;
    delete updatedSheet.targetsShot;
    delete updatedSheet.arrowsShot;
    await requestToPromise(tx.objectStore("scoreSheets").put(updatedSheet));
  });
}
