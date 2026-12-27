import type { ActivityCourseSnapshot, ActivityTargetSnapshot, ShotRecord, ShootingFormatSnapshot } from "@/lib/models";
import { calculateTargetScore } from "@/lib/data/target-score-calculation";
import { resolveArrowPoints, resolveSequenceArrowNumber, resolveShootingUnitArrowLimit } from "@/lib/data/shooting-configuration";

export type TrainingScoreSummary = {
  scoreTotal: number;
  spotCount: number;
  targetsShot: number;
  arrowsShot: number;
};

export type TrainingScoringLane = {
  targetId: string;
  componentId?: string;
  positionId?: string;
  targetTypeId: string;
  componentOrder: number;
  positionOrder: number;
  arrowsAllowed: number;
};

/**
 * Builds the scoring sequence for a target. Historical component-position links
 * are treated as separate scoring components; firing-point terminology and
 * firing-point counts never participate in scoring.
 */
export function buildTrainingScoringLanes(
  target: ActivityTargetSnapshot,
  format?: ShootingFormatSnapshot,
): TrainingScoringLane[] {
  const lanes: TrainingScoringLane[] = [];
  const targetConfiguration = target.shootingConfigurations
    .find((item) => item.configuration.shootingFormatId === format?.id)?.configuration;
  const components = target.components.slice().sort((a, b) => a.component.order - b.component.order);
  const legacyLaneCount = target.target.kind === "simple"
    ? Math.max(target.positions.length, 1)
    : Math.max(components.reduce((count, item) => count + Math.max(
      target.componentPositions.filter((link) => link.targetComponentId === item.component.id).length,
      1,
    ), 0), 1);
  const addLane = (
    componentId: string | undefined,
    targetTypeId: string,
    positionId: string | undefined,
    componentOrder: number,
    positionOrder: number,
    arrowsOverride?: number,
  ) => {
    lanes.push({
      targetId: target.target.id,
      componentId,
      positionId,
      targetTypeId,
      componentOrder,
      positionOrder,
      arrowsAllowed: resolveShootingUnitArrowLimit(format, legacyLaneCount, arrowsOverride ?? targetConfiguration?.arrowsAllowed),
    });
  };

  if (target.target.kind === "simple") {
    // Les positions ne sont conservées que pour relire les anciens instantanés.
    const historicalPositions = target.positions.slice().sort((a, b) => a.order - b.order);
    if (historicalPositions.length) {
      for (const position of historicalPositions) addLane(undefined, target.target.targetTypeId, position.id, 0, position.order);
    } else {
      addLane(undefined, target.target.targetTypeId, undefined, 0, 0);
    }
    return lanes;
  }

  for (const item of components) {
    const component = item.component;
    const historicalLinks = target.componentPositions
      .filter((link) => link.targetComponentId === component.id)
      .sort((a, b) => a.order - b.order);
    if (historicalLinks.length) {
      for (const link of historicalLinks) {
        addLane(component.id, component.targetTypeId, link.targetPositionId, component.order, link.order, link.arrowsAllowed);
      }
    } else {
      // Nouveau modèle : exactement une unité de score par composant.
      addLane(component.id, component.targetTypeId, undefined, component.order, 0);
    }
  }
  return lanes;
}

/** Calculates the authoritative training summary from the frozen course snapshot and saved arrow records. */
export function calculateTrainingScoreSummary(
  snapshot: ActivityCourseSnapshot,
  shootingFormatId: string,
  scoringCategoryId: string | undefined,
  shots: readonly ShotRecord[],
  targetCountOverride?: number,
): TrainingScoreSummary {
  const ruleset = snapshot.rulesetSnapshot;
  const format = ruleset?.configuration.shootingFormats?.find((item) => item.id === shootingFormatId);
  if (!ruleset || !format) throw new Error("Le format de tir est absent de l'instantané figé de la feuille.");
  const categoryIds = (ruleset.configuration.categories ?? []).map((category) => category.id);
  if (scoringCategoryId && !categoryIds.includes(scoringCategoryId)) {
    throw new Error("La catégorie de score est absente de l'instantané figé de la feuille.");
  }
  const spotZoneIds = new Set(ruleset.configuration.targetZones.filter((zone) => zone.isSpot || zone.code.trim().toLocaleUpperCase("fr") === "SPOT").map((zone) => zone.id));
  const scoringRules = ruleset.configuration.scoringRules.filter((rule) => rule.result === "hit" && !spotZoneIds.has(rule.targetZoneId));
  const courseFinalTargetCount = snapshot.course.targetCountValidatedAt ? snapshot.course.validatedTargetCount : undefined;
  const finalTargetCount = targetCountOverride ?? courseFinalTargetCount;
  if (finalTargetCount !== undefined && (!Number.isInteger(finalTargetCount) || finalTargetCount < 1 || finalTargetCount > snapshot.targets.length)) {
    throw new Error("Le nombre final de cibles validé est incohérent avec l'instantané du parcours.");
  }
  const targets = finalTargetCount === undefined
    ? snapshot.targets
    : snapshot.targets.slice().sort((a, b) => a.target.number.localeCompare(b.target.number, undefined, { numeric: true })).slice(0, finalTargetCount);
  const targetIds = new Set(targets.map((item) => item.target.id));
  for (const shot of shots) {
    if (shot.targetId && !targetIds.has(shot.targetId)) {
      throw new Error("Une flèche référence une cible située au-delà du nombre final validé ou absente de l'instantané figé.");
    }
  }

  let scoreTotal = 0;
  let spotCount = 0;
  for (const target of targets) {
    const lanes = buildTrainingScoringLanes(target, format);
    const targetShots = shots.filter((shot) => shot.targetId === target.target.id);
    const unmatched = targetShots.filter((shot) => !lanes.some((lane) =>
      (shot.targetComponentId ?? "") === (lane.componentId ?? "") &&
      (shot.targetPositionId ?? "") === (lane.positionId ?? ""),
    ));
    if (unmatched.length) throw new Error("Une flèche enregistrée ne correspond à aucun composant de comptabilisation de l'instantané.");
    const laneEntries = lanes.map((lane) => ({
      lane,
      shots: targetShots.filter((shot) =>
        (shot.targetComponentId ?? "") === (lane.componentId ?? "") &&
        (shot.targetPositionId ?? "") === (lane.positionId ?? ""),
      ),
    }));
    const targetConfiguration = target.shootingConfigurations
      .find((item) => item.configuration.shootingFormatId === shootingFormatId)?.configuration;
    const spotCounting = targetConfiguration?.spotCounting;
    // Legacy scoring counts spots by default; only an explicit target override disables it.
    const spotsEnabled = spotCounting?.enabled ?? true;
    if (spotsEnabled) {
      const maxSpots = spotCounting?.maxPerComponent ?? format.spotCounting?.maxPerComponent;
      for (const entry of laneEntries) {
        const laneSpots = entry.shots.filter((shot) => shot.result === "hit" && shot.isSpot).length;
        spotCount += maxSpots === undefined ? laneSpots : Math.min(laneSpots, maxSpots);
      }
    }
    const aggregation = targetConfiguration?.scoreAggregation ?? format.scoreAggregation;
    scoreTotal += calculateTargetScore(aggregation, laneEntries, (lane, shot) => {
      if (shot.result !== "hit" || !shot.hitZoneId) return 0;
      const laneIndex = lanes.indexOf(lane);
      const sequenceArrowNumber = resolveSequenceArrowNumber(lanes, laneIndex, shot.shotNumber);
      return resolveArrowPoints({
        format,
        rules: scoringRules,
        categoryId: scoringCategoryId,
        categoryIds,
        targetTypeId: lane.targetTypeId,
        targetZoneId: shot.hitZoneId,
        shotNumber: sequenceArrowNumber,
      });
    });
  }

  const arrowsShot = shots.filter((shot) => shot.result !== "not_shot").length;
  // Une cible existe dès son ajout au parcours ; il n'y a pas de statut « cible non tirée » en entraînement.
  const targetsShot = targets.length;
  return { scoreTotal, spotCount, targetsShot, arrowsShot };
}
