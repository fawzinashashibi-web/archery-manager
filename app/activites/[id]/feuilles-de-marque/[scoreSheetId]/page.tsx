"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";

/**
 * Génère un identifiant compatible avec les navigateurs mobiles en HTTP local.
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

import Link from "next/link";
import { useParams } from "next/navigation";
import { getLocalCalendarDate, hasCompleteScoringRuleValidity } from "@/lib/models";
import type {
  Activity,
  ActivityCourseSnapshot,
  ActivityRulesetSnapshot,
  ScoreSheet,
  ShotRecord,
  TargetType,
} from "@/lib/models";
import { getActivity, updateCompetitionOrganizerLogo } from "@/lib/data/activity-service";
import { getActivityCourseData, saveActivityTarget, saveActivityTargetWithComponents } from "@/lib/data/course-service";
import {
  getScoreSheet,
  saveScoreSheetSummary,
  setScoreSheetEntryStatus,
} from "@/lib/data/score-sheet-service";
import { setScoreSheetTargetValidated, setScoreSheetTargetCountValidated } from "@/lib/data/score-sheet-target-validation-service";
import { getPersonalActivityRecordBySourceSheet, saveTrainingScoreSheetToPersonalActivities } from "@/lib/data/personal-activity-service";
import {
  deleteShotRecord,
  listShotRecords,
  saveShotRecord,
} from "@/lib/data/shot-record-service";
import { calculateTargetLaneScore, calculateTargetScore } from "@/lib/data/target-score-calculation";
import { buildTrainingScoringLanes } from "@/lib/data/training-score-calculation";
import { getTrainingScoreFormatKind, selectTrainingScoreZones } from "@/lib/data/training-score-options";
import { resolveArrowPoints, resolveSequenceArrowNumber, selectShootingFormat } from "@/lib/data/shooting-configuration";
import { createMediaObjectUrl, deleteMediaAssetIfUnreferenced, importImageFile } from "@/lib/data/media-service";
import { getOrganization } from "@/lib/data/organization-service";

type SnapshotRule = {
  categoryId: string;
  targetTypeId: string;
  targetZoneId?: string;
  points: number;
  shotNumber?: number;
};

type SnapshotZone = {
  id: string;
  targetTypeId: string;
  code: string;
  name: string;
  order: number;
  isSpot?: boolean;
};

type FormatView = {
  id: string;
  code: string;
  name: string;
  description?: string;
  arrowsPerShootingUnit: number;
  arrowsMode: "fixed" | "up_to";
  stopAfterScoringHit: boolean;
  scoreAggregation: "sum" | "first_hit";
  spotCounting: { enabled: boolean; maxPerComponent?: number };
  arrowScoringOverrides?: Array<{ shotNumber: number; targetZoneId: string; points: number }>;
  additionalRules?: Record<string, unknown>;
};

type Lane = {
  id: string;
  targetId: string;
  componentId?: string;
  positionId?: string;
  targetTypeId: string;
  title: string;
  arrowsAllowed: number;
  componentOrder: number;
  positionOrder: number;
};

type TargetView = {
  id: string;
  number: string;
  name: string;
  componentCount: number;
  lanes: Lane[];
  stopAfterScoringHit: boolean;
  scoreAggregation: "sum" | "first_hit";
  spotCounting: { enabled: boolean; maxPerComponent?: number };
};

function formatDate(value?: string) {
  if (!value) return "Non renseignée";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("fr-FR");
}

function statusLabel(status: ScoreSheet["status"]) {
  const labels: Record<ScoreSheet["status"], string> = {
    in_progress: "En cours",
    completed: "Terminée",
    incomplete: "Incomplète",
    submitted: "Soumise",
    verified: "Vérifiée",
    validated: "Validée",
    disputed: "Contestée",
    corrected: "Corrigée",
  };
  return labels[status];
}

function makeTargets(snapshot: ActivityCourseSnapshot, targetTypes: TargetType[], format: FormatView | null): TargetView[] {
  return snapshot.targets
    .slice()
    .sort((a, b) => a.target.number.localeCompare(b.target.number, undefined, { numeric: true }))
    .map((targetSnapshot) => {
      const { target, targetType, components, shootingConfigurations } = targetSnapshot;
      const targetShootingConfig = shootingConfigurations.find((item) => item.configuration.shootingFormatId === format?.id)?.configuration;
      const lanes: Lane[] = buildTrainingScoringLanes(targetSnapshot, format ?? undefined).map((scoringLane, index) => {
        const componentName = components.find((item) => item.component.id === scoringLane.componentId)?.component.name;
        return {
          id: [target.id, scoringLane.componentId ?? "target", scoringLane.positionId ?? "all"].join(":"),
          targetId: target.id,
          componentId: scoringLane.componentId,
          positionId: scoringLane.positionId,
          targetTypeId: scoringLane.targetTypeId,
          title: target.kind === "simple" ? "Cible" : `Composant ${scoringLane.componentOrder}${componentName ? ` — ${componentName}` : ""}`,
          arrowsAllowed: scoringLane.arrowsAllowed,
          componentOrder: scoringLane.componentOrder,
          positionOrder: scoringLane.positionOrder,
        };
      });
      const displayName = target.name?.trim() || (target.kind === "simple"
        ? targetType?.name ?? targetTypes.find((item) => item.id === target.targetTypeId)?.name ?? "Cible"
        : "Cible composée");
      return {
        id: target.id,
        number: target.number,
        name: displayName,
        componentCount: target.kind === "composite" ? components.length : 1,
        lanes,
        stopAfterScoringHit: targetShootingConfig?.stopAfterScoringHit ?? format?.stopAfterScoringHit ?? false,
        scoreAggregation: targetShootingConfig?.scoreAggregation ?? format?.scoreAggregation ?? "sum",
        spotCounting: {
          enabled: true,
          maxPerComponent: targetShootingConfig?.spotCounting?.maxPerComponent ?? format?.spotCounting.maxPerComponent,
        },
      };
    });
}

function IndividualScoreSheetContent() {
  const params = useParams<{ id: string; scoreSheetId: string }>();
  const activityId = params.id;
  const scoreSheetId = params.scoreSheetId;

  const [activity, setActivity] = useState<Activity | null>(null);
  const [sheet, setSheet] = useState<ScoreSheet | null>(null);
  const [courseSnapshot, setCourseSnapshot] = useState<ActivityCourseSnapshot | null>(null);
  const [rulesetSnapshot, setRulesetSnapshot] = useState<ActivityRulesetSnapshot | null>(null);
  const [targetTypes, setTargetTypes] = useState<TargetType[]>([]);
  const [shots, setShots] = useState<ShotRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [logoAlt, setLogoAlt] = useState("Logo de l'organisateur");
  const [logoUploading, setLogoUploading] = useState(false);
  const [nextTargetName, setNextTargetName] = useState("");
  const [individualTargetCount, setIndividualTargetCount] = useState("");
  const [nextTargetKind, setNextTargetKind] = useState<"simple" | "composite">("simple");
  const [nextTargetComponentCount, setNextTargetComponentCount] = useState("2");
  const [personalRecordSaved, setPersonalRecordSaved] = useState(false);
  const [showRuleInfo, setShowRuleInfo] = useState(false);

  useEffect(() => {
    let active = true;
    let revokeLogo: (() => void) | undefined;
    async function load() {
      try {
        const [currentActivity, currentSheet, courseData, records, referenceData, personalRecord] = await Promise.all([
          getActivity(activityId),
          getScoreSheet(scoreSheetId),
          getActivityCourseData(activityId),
          listShotRecords(scoreSheetId),
          import("@/lib/data/ruleset-service").then((module) => module.getRulesetData()),
          getPersonalActivityRecordBySourceSheet(scoreSheetId),
        ]);
        if (!active) return;
        let logoAssetId = currentActivity?.organizerLogoMediaAssetId;
        let currentLogoAlt = currentActivity?.title ?? "Logo de l'organisateur";
        if (!logoAssetId && currentActivity?.organizationId) {
          const organization = await getOrganization(currentActivity.organizationId);
          logoAssetId = organization?.logoMediaAssetId;
          currentLogoAlt = organization?.name ?? currentLogoAlt;
        }
        if (logoAssetId) {
          const logo = await createMediaObjectUrl(logoAssetId);
          if (!active) {
            logo?.revoke();
            return;
          }
          setLogoUrl(logo?.url ?? "");
          setLogoAlt(currentLogoAlt);
          revokeLogo = logo?.revoke;
        } else {
          setLogoUrl("");
          setLogoAlt("Logo de l'organisateur");
        }
        const matchingSheet = currentSheet?.activityId === activityId ? currentSheet : undefined;
        const selectedCourseSnapshot = matchingSheet
          ? courseData.snapshots.find((item) => item.id === matchingSheet.courseSnapshotId) ?? null
          : null;
        const selectedRulesetSnapshot = matchingSheet
          ? courseData.rulesetSnapshots.find((item) => item.id === matchingSheet.rulesetSnapshotId)
            ?? selectedCourseSnapshot?.rulesetSnapshot ?? null
          : null;
        setActivity(currentActivity ?? null);
        setSheet(matchingSheet ?? null);
        setCourseSnapshot(selectedCourseSnapshot);
        setIndividualTargetCount(String(matchingSheet?.validatedTargetCount ?? selectedCourseSnapshot?.course.validatedTargetCount ?? ""));
        setRulesetSnapshot(selectedRulesetSnapshot);
        setShots(records);
        setTargetTypes(referenceData.targetTypes);
        setPersonalRecordSaved(Boolean(personalRecord));
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger la feuille.");
      } finally {
        if (active) setLoaded(true);
      }
    }
    void load();
    return () => {
      active = false;
      revokeLogo?.();
    };
  }, [activityId, scoreSheetId, activity?.organizerLogoMediaAssetId]);

  async function handleCompetitionLogoChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !activity || (activity.type !== "competition" && activity.type !== "friendly_competition") || logoUploading) return;
    setLogoUploading(true);
    setError("");
    try {
      const previousLogoId = activity.organizerLogoMediaAssetId;
      const asset = await importImageFile(file);
      const updated = await updateCompetitionOrganizerLogo(activity.id, asset.id);
      setActivity(updated);
      if (previousLogoId && previousLogoId !== asset.id) await deleteMediaAssetIfUnreferenced(previousLogoId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer le logo de la compétition.");
    } finally {
      setLogoUploading(false);
    }
  }

  async function removeCompetitionLogo() {
    if (!activity?.organizerLogoMediaAssetId || logoUploading) return;
    setLogoUploading(true);
    setError("");
    try {
      const previousLogoId = activity.organizerLogoMediaAssetId;
      const updated = await updateCompetitionOrganizerLogo(activity.id, undefined);
      setActivity(updated);
      await deleteMediaAssetIfUnreferenced(previousLogoId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de retirer le logo de la compétition.");
    } finally {
      setLogoUploading(false);
    }
  }

  const format = useMemo<FormatView | null>(() => {
    const formats = rulesetSnapshot?.configuration.shootingFormats ?? [];
    const selected = selectShootingFormat(formats, sheet?.shootingFormatId);
    if (!selected) return null;
    return {
      id: selected.id,
      code: selected.code ?? "",
      name: selected.name,
      description: selected.description,
      arrowsPerShootingUnit: selected.arrowsPerShootingUnit,
      arrowsMode: selected.arrowsMode ?? "fixed",
      stopAfterScoringHit: selected.stopAfterScoringHit,
      scoreAggregation: selected.scoreAggregation ?? "sum",
      spotCounting: selected.spotCounting,
      arrowScoringOverrides: selected.arrowScoringOverrides ?? [],
      additionalRules: selected.additionalRules,
    };
  }, [rulesetSnapshot, sheet?.shootingFormatId]);

  const categories = rulesetSnapshot?.configuration.categories ?? [];
  const categoryId = sheet?.scoringCategoryId ?? "";
  const zones = (rulesetSnapshot?.configuration.targetZones ?? []).filter(
    (zone): zone is typeof zone & { id: string } => typeof zone.id === "string" && zone.id.length > 0,
  ) as SnapshotZone[];
  const scoringRules = useMemo(
    () => (rulesetSnapshot?.configuration.scoringRules ?? []) as SnapshotRule[],
    [rulesetSnapshot],
  );
  const targets = useMemo(() => {
    if (!courseSnapshot) return [];
    const finalCount = sheet?.validatedTargetCount ?? (courseSnapshot.course.targetCountValidatedAt ? courseSnapshot.course.validatedTargetCount : undefined);
    const visibleSnapshot = finalCount === undefined
      ? courseSnapshot
      : { ...courseSnapshot, targets: courseSnapshot.targets.slice().sort((a, b) => a.target.number.localeCompare(b.target.number, undefined, { numeric: true })).slice(0, finalCount) };
    return makeTargets(visibleSnapshot, targetTypes, format);
  }, [courseSnapshot, sheet?.validatedTargetCount, targetTypes, format]);

  const isCompetition = activity?.type === "competition" || activity?.type === "friendly_competition";
  const isTraining = activity?.type === "individual_training" || activity?.type === "collective_training" || activity?.type === "open_training";
  const firstName = sheet?.archerIdentity?.firstName ?? "";
  const lastName = sheet?.archerIdentity?.lastName ?? "";

  const laneShots = useCallback((lane: Lane) => shots.filter((shot) =>
    shot.targetId === lane.targetId &&
    (shot.targetComponentId ?? "") === (lane.componentId ?? "") &&
    (shot.targetPositionId ?? "") === (lane.positionId ?? "")
  ), [shots]);

  const shotFor = useCallback((lane: Lane, number: number) =>
    laneShots(lane).find((shot) => shot.shotNumber === number), [laneShots]);

  const scoringArrowNumber = useCallback((lane: Lane, shotNumber: number) => {
    const target = targets.find((item) => item.id === lane.targetId);
    if (!target) return shotNumber;
    const unitIndex = target.lanes.findIndex((item) => item.id === lane.id);
    return resolveSequenceArrowNumber(target.lanes, unitIndex, shotNumber);
  }, [targets]);

  const pointsForZone = useCallback((lane: Lane, shotNumber: number, zoneId: string) => {
    try {
      return resolveArrowPoints({
        format: format ?? undefined,
        rules: scoringRules.filter((rule) =>
          (rule as SnapshotRule & { result?: string }).result !== "miss" &&
          !zones.some((zone) => zone.id === rule.targetZoneId && (zone.isSpot || zone.code.trim().toLocaleUpperCase("fr") === "SPOT"))
        ),
        categoryId: categoryId || undefined,
        categoryIds: categories.map((category) => category.id),
        targetTypeId: lane.targetTypeId,
        targetZoneId: zoneId,
        shotNumber: scoringArrowNumber(lane, shotNumber),
      });
    } catch {
      // Une ambiguïté de barème doit être résolue dans la configuration du parcours.
      // L'écran reste utilisable ; le service bloque la clôture tant que le calcul
      // n'est pas déterministe.
      return 0;
    }
  }, [categories, categoryId, format, scoringArrowNumber, scoringRules, zones]);

  const pointsFor = useCallback((lane: Lane, shot: ShotRecord) => {
    if (shot.result !== "hit" || !shot.hitZoneId) return 0;
    return pointsForZone(lane, shot.shotNumber, shot.hitZoneId);
  }, [pointsForZone]);

  const isMaximumScoringZone = useCallback((lane: Lane, shotNumber: number, zoneId: string) => {
    const candidates = zones
      .filter((zone) => zone.targetTypeId === lane.targetTypeId && !zone.isSpot && zone.code.trim().toLocaleUpperCase("fr") !== "SPOT")
      .map((zone) => pointsForZone(lane, shotNumber, zone.id));
    const maximum = candidates.length ? Math.max(...candidates) : 0;
    return maximum > 0 && pointsForZone(lane, shotNumber, zoneId) === maximum;
  }, [pointsForZone, zones]);

  const totals = useMemo(() => {
    let score = 0;
    let spotCount = 0;
    for (const target of targets) {
      for (const lane of target.lanes) {
        // Le décompte informatif des spots est systématique, indépendamment du règlement.
        spotCount += laneShots(lane).filter((entry) => entry.isSpot).length;
      }
      score += calculateTargetScore(target.scoreAggregation, target.lanes.map((lane) => ({ lane, shots: laneShots(lane) })), pointsFor);
    }
    const arrowsActuallyShot = shots.filter((shot) => shot.result !== "not_shot");
    // Une cible est comptabilisée dès qu'elle appartient au parcours, même si aucune flèche n'a encore été saisie.
    const targetsShot = targets.length;
    return { score, spotCount, targetsShot, arrowsShot: arrowsActuallyShot.length };
  }, [targets, laneShots, pointsFor]);

  async function persistShot(lane: Lane, number: number, value: string) {
    if (!sheet || !editable) return;
    setSaving(true);
    setError("");
    try {
      const previous = shotFor(lane, number);
      if (!value) {
        if (previous) {
          await deleteShotRecord(previous.id);
          setShots((current) => current.filter((item) => item.id !== previous.id));
          setSheet((current) => current ? { ...current, validatedTargetIds: (current.validatedTargetIds ?? []).filter((id) => id !== lane.targetId) } : current);
        }
      } else {
        const result = value === "__MISS__" ? "miss" as const : "hit" as const;
        const hitZoneId = result === "hit" ? value : undefined;
        const targetConfig = targets.find((item) => item.id === lane.targetId);
        const isAnimalRound = getTrainingScoreFormatKind(format, rulesetSnapshot?.rulesetName) === "animal_round";
      if (targetConfig?.stopAfterScoringHit && !isAnimalRound) {
          const currentOrder = [lane.componentOrder, lane.positionOrder, number];
          const compareOrder = (left: number[], right: number[]) => left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
          const orderForShot = (item: ShotRecord) => {
            const itemLane = targetConfig.lanes.find((candidate) =>
              candidate.componentId === item.targetComponentId && candidate.positionId === item.targetPositionId
            );
            return [itemLane?.componentOrder ?? 0, itemLane?.positionOrder ?? 0, item.shotNumber];
          };
          const earlierHit = shots.some((item) =>
            item.id !== previous?.id && item.targetId === lane.targetId && item.result === "hit" && Boolean(item.hitZoneId) &&
            compareOrder(orderForShot(item), currentOrder) < 0
          );
          if (earlierHit) throw new Error("Le tir doit s'arrêter après le premier impact marquant sur la cible.");
          if (result === "hit") {
            const laterShot = shots.some((item) =>
              item.id !== previous?.id && item.targetId === lane.targetId &&
              compareOrder(orderForShot(item), currentOrder) > 0
            );
            if (laterShot) throw new Error("Un impact marquant ne peut pas précéder des flèches déjà enregistrées sur la cible.");
          }
        }
        const record = await saveShotRecord({
          id: previous?.id ?? createCompatibleId(),
          scoreSheetId: sheet.id,
          shotNumber: number,
          targetId: lane.targetId,
          targetComponentId: lane.componentId,
          targetPositionId: lane.positionId,
          result,
          hitZoneId,
          isSpot: result === "hit" && previous?.isSpot === true && Boolean(hitZoneId && isMaximumScoringZone(lane, number, hitZoneId)),
        });
        setShots(await listShotRecords(sheet.id));
        setSheet((current) => current ? { ...current, validatedTargetIds: (current.validatedTargetIds ?? []).filter((id) => id !== lane.targetId) } : current);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La sauvegarde de la flèche a échoué.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleSpot(lane: Lane, number: number, checked: boolean) {
    if (!sheet || !editable) return;
    const previous = shotFor(lane, number);
    if (!previous || previous.result !== "hit" || !previous.hitZoneId) return;
    if (checked && !isMaximumScoringZone(lane, number, previous.hitZoneId)) {
      setError("Un spot ne peut être attribué qu'à une flèche ayant obtenu le score maximal.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const updated = await saveShotRecord({
        id: previous.id,
        scoreSheetId: sheet.id,
        shotNumber: previous.shotNumber,
        targetId: previous.targetId,
        targetComponentId: previous.targetComponentId,
        targetPositionId: previous.targetPositionId,
        result: previous.result,
        hitZoneId: previous.hitZoneId,
        isSpot: checked,
      });
      setShots((current) => current.map((item) => item.id === updated.id ? updated : item));
      setSheet((current) => current ? { ...current, validatedTargetIds: (current.validatedTargetIds ?? []).filter((id) => id !== lane.targetId) } : current);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de modifier le spot.");
    } finally {
      setSaving(false);
    }
  }

  const summarySheetId = sheet?.id;
  const summarySheetStatus = sheet?.status;

  useEffect(() => {
    if (activity?.scoringEnabled === false || !summarySheetId || (summarySheetStatus !== "in_progress" && summarySheetStatus !== "incomplete" && !(isTraining && summarySheetStatus === "completed"))) return;
    const timer = window.setTimeout(() => {
      void saveScoreSheetSummary(summarySheetId, { scoreTotal: totals.score, spotCount: totals.spotCount, targetsShot: totals.targetsShot, arrowsShot: totals.arrowsShot }).then(setSheet).catch((reason) => {
        setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer le total.");
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [summarySheetId, summarySheetStatus, isTraining, activity?.scoringEnabled, totals.score, totals.spotCount, totals.targetsShot, totals.arrowsShot]);

  async function validateTarget(targetId: string) {
    if (!sheet || !editable || sheet.validatedTargetIds?.includes(targetId)) return;
    setSaving(true);
    setError("");
    try {
      setSheet(await setScoreSheetTargetValidated(sheet.id, targetId, true));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de valider cette cible.");
    } finally {
      setSaving(false);
    }
  }

  async function validateIndividualTargetCount() {
    if (!sheet || !individualTargetCount || saving) return;
    setSaving(true);
    setError("");
    try {
      const updated = await setScoreSheetTargetCountValidated(sheet.id, Number(individualTargetCount));
      setSheet(updated);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de valider le nombre individuel de cibles.");
    } finally {
      setSaving(false);
    }
  }

  async function addNextOpenTarget() {
    if (!sheet || !courseSnapshot || !editable || courseSnapshot.course.targetMode !== "open") return;
    setSaving(true);
    setError("");
    try {
      const orderedTargets = courseSnapshot.targets.slice().sort((a, b) =>
        a.target.number.localeCompare(b.target.number, undefined, { numeric: true }),
      );
      const last = orderedTargets[orderedTargets.length - 1];
      const nextNumber = String(orderedTargets.reduce((maximum, item) =>
        Math.max(maximum, Number(item.target.number) || 0), 0) + 1);
      const targetTypeId = last?.target.kind === "simple"
        ? last.target.targetTypeId
        : last?.components[0]?.component.targetTypeId
          ?? rulesetSnapshot?.configuration.scoringRules[0]?.targetTypeId
          ?? targetTypes[0]?.id;
      if (!targetTypeId) throw new Error("Aucun type de référence n'est disponible pour créer la cible suivante.");
      const now = new Date().toISOString();
      const targetName = nextTargetName.trim() || `Cible ${nextNumber}`;
      if (nextTargetKind === "composite") {
        const componentCount = Math.max(1, Math.min(20, Number(nextTargetComponentCount) || 1));
        const target = {
          id: createCompatibleId(), activityId, courseId: sheet.courseId,
          number: nextNumber, name: targetName, kind: "composite" as const,
          compositeType: "other" as const, createdAt: now, updatedAt: now,
        };
        const components = Array.from({ length: componentCount }, (_, index) => ({
          id: createCompatibleId(), activityTargetId: target.id, order: index + 1,
          targetTypeId, name: `Composant ${index + 1}`, createdAt: now, updatedAt: now,
        }));
        await saveActivityTargetWithComponents(target, components);
      } else {
        await saveActivityTarget({
          id: createCompatibleId(), activityId, courseId: sheet.courseId,
          number: nextNumber, name: targetName, kind: "simple", targetTypeId,
          createdAt: now, updatedAt: now,
        });
      }
      window.location.reload();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de créer la cible suivante.");
      setSaving(false);
    }
  }

  async function saveToPersonalActivities() {
    if (!sheet || !isTraining || sheet.status !== "completed" || !sheet.archerProfileId || saving || personalRecordSaved) return;
    setSaving(true);
    setError("");
    try {
      await saveTrainingScoreSheetToPersonalActivities(sheet.id);
      setPersonalRecordSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible d'enregistrer cette fiche dans Mes Activités.");
    } finally {
      setSaving(false);
    }
  }

  async function completeSheet() {
    if (!sheet || !window.confirm("Marquer cette feuille comme terminée ?")) return;
    setSaving(true);
    setError("");
    try {
      const summarized = await saveScoreSheetSummary(sheet.id, { scoreTotal: totals.score, spotCount: totals.spotCount });
      const completed = await setScoreSheetEntryStatus(sheet.id, "completed");
      setSheet({ ...summarized, ...completed });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de terminer la feuille.");
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return <main className="p-6">Chargement de la feuille…</main>;
  if (error && !sheet) return <main className="space-y-4 p-6"><h1 className="text-xl font-bold">Erreur de chargement</h1><p>{error}</p><Link className="text-blue-700" href={`/activites/${activityId}/feuilles-de-marque`}>Retour aux feuilles</Link></main>;
  if (!activity || !sheet || !courseSnapshot) {
    return <main className="space-y-4 p-6"><h1 className="text-xl font-bold">Feuille de marque introuvable</h1><p className="text-gray-600">La fiche ou l&apos;un de ses instantanés historiques est absent.</p><Link href={`/activites/${activityId}/feuilles-de-marque`} className="text-blue-700">Retour aux feuilles de marque</Link></main>;
  }

  const editable = activity.scoringEnabled !== false && (sheet.status === "in_progress" || sheet.status === "incomplete" || (isTraining && sheet.markingRole === "single" && sheet.status === "completed"));
  const currentActivityDate = getLocalCalendarDate(activity.startsAt);
  const rulesetDateMismatch = Boolean(rulesetSnapshot?.activityDate && currentActivityDate && rulesetSnapshot.activityDate !== currentActivityDate);
  const title = isCompetition ? `Score Sheet: ${activity.title}` : "Training Score Sheet";

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap justify-between gap-3 print:hidden">
        <Link href={`/activites/${activityId}/feuilles-de-marque`} className="text-sm text-blue-700">← Retour aux feuilles de marque</Link>
        <div className="flex gap-2">
          {isTraining && editable && courseSnapshot.course.targetMode === "open" && activity.status !== "completed" && (
            <div className="flex flex-wrap items-center gap-2">
              <input aria-label="Nom ou identifiant de la prochaine cible" placeholder="Nom de la cible (facultatif)" value={nextTargetName} onChange={(event) => setNextTargetName(event.target.value)} className="rounded-lg border px-3 py-2 text-sm" />
              <select aria-label="Type de la prochaine cible" value={nextTargetKind} onChange={(event) => setNextTargetKind(event.target.value as "simple" | "composite")} className="rounded-lg border bg-white px-3 py-2 text-sm">
                <option value="simple">Cible simple</option>
                <option value="composite">Cible composée</option>
              </select>
              {nextTargetKind === "composite" && <input required aria-label="Nombre de composants" type="number" min="1" max="20" value={nextTargetComponentCount} onChange={(event) => setNextTargetComponentCount(event.target.value)} className="w-24 rounded-lg border px-3 py-2 text-sm" />}
              <button type="button" onClick={() => void addNextOpenTarget()} disabled={saving} className="rounded-lg border border-blue-700 px-4 py-2 text-sm font-semibold text-blue-800 disabled:opacity-50">Passer à la cible suivante</button>
            </div>
          )}
          {isTraining && sheet.status === "completed" && sheet.archerProfileId && (
            <button type="button" onClick={() => void saveToPersonalActivities()} disabled={saving || personalRecordSaved} className="rounded-lg border border-emerald-700 px-4 py-2 text-sm font-semibold text-emerald-800 disabled:opacity-50">
              {personalRecordSaved ? "Enregistrée dans Mes Activités" : "Sauvegarder dans mes Activités"}
            </button>
          )}
          {(!isTraining || activity.status === "completed") && <button onClick={() => window.print()} className="rounded-lg border px-4 py-2 text-sm">Imprimer</button>}
          {activity.scoringEnabled !== false && (sheet.status === "in_progress" || sheet.status === "incomplete") && <button onClick={completeSheet} disabled={saving} className="rounded-lg bg-blue-700 px-4 py-2 text-sm text-white disabled:opacity-50">Terminer la feuille</button>}
        </div>
      </div>

      <article className="space-y-6 rounded-xl border bg-white p-5 print:border-0 print:p-0">
        <header className="flex items-center gap-4 border-b-2 border-gray-800 pb-4">
          <div className="flex shrink-0 flex-col items-center gap-2">
            <div className="flex h-20 w-20 items-center justify-center">
              {logoUrl
                ? <img src={logoUrl} alt={logoAlt} className="h-20 w-20 object-contain" />
                : <div className="flex h-20 w-20 items-center justify-center border border-dashed text-center text-xs text-gray-500">Logo de l&apos;organisateur</div>}
            </div>
            {isCompetition && (
              <div className="space-y-1 text-center print:hidden">
                <label className="inline-flex cursor-pointer items-center rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 shadow-sm hover:bg-amber-400">
                  {logoUploading ? "Chargement…" : "Parcourir"}
                  <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" disabled={logoUploading} onChange={(event) => void handleCompetitionLogoChange(event)} className="sr-only" />
                </label>
                {activity.organizerLogoMediaAssetId && <button type="button" onClick={() => void removeCompetitionLogo()} disabled={logoUploading} className="block w-full text-xs text-red-700 underline disabled:opacity-50">Retirer</button>}
                <p className="text-[10px] text-gray-500">Organisateur · 10 Mo max.</p>
              </div>
            )}
          </div>
          <div>
            <h1 className="text-xl font-bold">{title}</h1>
            <p className="text-sm text-gray-600">{activity.title}</p>
            <p className="text-xs text-gray-500">Date : {formatDate(activity.startsAt)}</p>
          </div>
        </header>

        <section>
          <h2 className="mb-3 text-lg font-bold">Informations sur l’archer</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded border p-3"><p className="text-xs text-gray-500">Prénom</p><p className="font-semibold">{firstName}</p></div>
            <div className="rounded border p-3"><p className="text-xs text-gray-500">Nom</p><p className="font-semibold">{lastName}</p></div>
            <div className="rounded border p-3"><p className="text-xs text-gray-500">Parcours</p><p className="font-semibold">{courseSnapshot.course.name}</p></div>
            {isCompetition && <div className="rounded border p-3"><p className="text-xs text-gray-500">Catégorie</p><p className="font-semibold">{categories.find((item) => item.id === categoryId)?.name ?? "Non renseignée"}</p></div>}
            {isCompetition && sheet.competitionRegistrationSnapshot && <>
              <div className="rounded border p-3"><p className="text-xs text-gray-500">Club d&apos;inscription</p><p className="font-semibold">{sheet.competitionRegistrationSnapshot.organizationName}</p></div>
              <div className="rounded border p-3"><p className="text-xs text-gray-500">N° de licence</p><p className="font-semibold">{sheet.competitionRegistrationSnapshot.licenseNumber}</p></div>
            </>}
          </div>
        </section>

        <section className="rounded-lg border p-4 print:hidden">
          <button
            type="button"
            aria-expanded={showRuleInfo}
            aria-controls="score-sheet-rule-info"
            onClick={() => setShowRuleInfo((current) => !current)}
            className="rounded-lg border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-50"
          >
            {showRuleInfo ? "Masquer les infos règles" : "Infos règles"}
          </button>
          {showRuleInfo && (
            <div id="score-sheet-rule-info" className="mt-4 space-y-3">
              <h2 className="text-lg font-bold">Règlement applicable</h2>
              {isTraining && !categoryId && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Aucune catégorie de calcul n’est imposée à cet entraînement. Le score est calculé automatiquement si le barème est identique dans toutes les catégories. Si les points diffèrent, choisissez une catégorie dans la configuration du parcours avant de créer les feuilles.</p>}
              {rulesetSnapshot ? (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div><p className="text-xs text-gray-500">Règlement</p><p className="font-semibold">{rulesetSnapshot.rulesetName}</p></div>
                  <div><p className="text-xs text-gray-500">Version</p><p className="font-semibold">{rulesetSnapshot.rulesetVersion}</p></div>
                  <div><p className="text-xs text-gray-500">Instantané</p><p className="font-semibold">{formatDate(rulesetSnapshot.capturedAt)}</p></div>
                  <div><p className="text-xs text-gray-500">Date de référence du barème</p><p className="font-semibold">{rulesetSnapshot.activityDate ?? "Inconnue (instantané historique)"}</p></div>
                  <div><p className="text-xs text-gray-500">Format de tir</p><p className="font-semibold">{format?.name ?? "Non renseigné"}</p></div>
                </div>
              ) : <p className="text-sm text-amber-800">Instantané du règlement indisponible.</p>}
              {rulesetSnapshot && !hasCompleteScoringRuleValidity(rulesetSnapshot) && <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Les périodes de validité n’ont pas pu être confirmées pour cet instantané historique. Le barème conservé est affiché sans reconstitution rétroactive.</p>}
              {rulesetDateMismatch && <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">La date de l’activité a changé depuis l’association du règlement. Cette feuille conserve son ancien instantané ; réassociez le règlement au parcours avant de créer de nouvelles feuilles.</p>}
              {format && (
                <div className="space-y-2 text-sm text-gray-600">
                  <p>{format.arrowsPerShootingUnit} flèche(s) maximum · {format.arrowsMode === "fixed" ? "nombre fixe" : "jusqu’au maximum"} · Répartition selon les composants de comptabilisation · Arrêt après impact : {format.stopAfterScoringHit ? "oui" : "non"} · Décompte des spots : systématique</p>
                  {format.description && <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 whitespace-pre-line text-slate-700">{format.description}</p>}
                </div>
              )}
            </div>
          )}
        </section>

        <section className="flex flex-wrap justify-between gap-3 rounded-lg bg-gray-50 p-3">
          <div><p className="text-xs text-gray-500">État de la feuille</p><p className="font-semibold">{statusLabel(sheet.status)}</p>{sheet.status === "completed" && isTraining && <p className="mt-1 text-xs text-emerald-700">Modification toujours autorisée pour cet entraînement</p>}</div>
          <div><p className="text-xs text-gray-500">Enregistrement</p><p className="font-semibold">{saving ? "Sauvegarde…" : "Automatique dans la base locale"}</p></div>
        </section>

        {activity.scoringEnabled === false && <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">La saisie des scores est désactivée pour cette activité. Cette feuille est consultable, mais ses données ne peuvent pas être modifiées.</p>}

        {error && <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {isTraining && (activity.type === "individual_training" || activity.type === "collective_training") && courseSnapshot.course.targetMode === "open" && !(courseSnapshot.course.validatedTargetCount && courseSnapshot.course.targetCountValidatedAt) && !sheet.validatedTargetCount && (sheet.status === "in_progress" || sheet.status === "incomplete") && <section className="rounded-lg border border-amber-300 bg-amber-50 p-4 print:hidden"><h2 className="font-semibold">{activity.type === "individual_training" ? "Nombre final de cibles" : "Départ anticipé du peloton"}</h2><p className="mt-1 text-sm text-slate-700">{activity.type === "individual_training" ? "Le marqueur confirme ici le nombre de cibles effectivement tirées pendant cet entraînement individuel." : "Si cet archer quitte le peloton avant la validation commune, le marqueur peut confirmer ici son nombre individuel de cibles. La feuille pourra ensuite être terminée sans attendre le reste du groupe."}</p><div className="mt-3 flex flex-wrap items-end gap-2"><label className="space-y-1 text-sm font-medium">Nombre de cibles tirées<input type="number" min="1" max={courseSnapshot.targets.length} value={individualTargetCount} onChange={(event) => setIndividualTargetCount(event.target.value)} className="block w-36 rounded border px-3 py-2" /></label><button type="button" disabled={saving || !individualTargetCount || Number(individualTargetCount) > courseSnapshot.targets.length} onClick={() => void validateIndividualTargetCount()} className="rounded-lg border border-amber-700 px-3 py-2 text-sm font-semibold text-amber-900 disabled:opacity-50">Valider pour cet archer</button></div></section>}
        {sheet.validatedTargetCount !== undefined && <p className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900 print:hidden">Nombre individuel validé : {sheet.validatedTargetCount} cible(s).</p>}

        <section>
          <div className="mb-4">
            <h2 className="text-lg font-bold">Feuille de marque</h2>
            <p className="text-sm text-gray-600">{targets.length} cible(s) · Chaque modification est enregistrée dans IndexedDB.</p>
          </div>
          {!format && <p className="rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">Aucun format de tir n&apos;est présent dans l&apos;instantané. La saisie est désactivée.</p>}
          {targets.map((target, targetIndex) => {
            const targetLanes = target.lanes.map((lane) => ({ lane, shots: laneShots(lane) }));
            const targetPoints = calculateTargetScore(target.scoreAggregation, targetLanes, pointsFor);
            const cumulativeScore = targets.slice(0, targetIndex + 1).reduce((sum, previousTarget) => {
              const previousLanes = previousTarget.lanes.map((lane) => ({ lane, shots: laneShots(lane) }));
              return sum + calculateTargetScore(previousTarget.scoreAggregation, previousLanes, pointsFor);
            }, 0);
            const targetValidated = sheet.validatedTargetIds?.includes(target.id) ?? false;
            const targetSpots = targetLanes.reduce((sum, item) => sum + item.shots.filter((shot) => shot.isSpot).length, 0);
            return (
              <div key={target.id} className="mb-3 overflow-hidden rounded-lg border bg-white break-inside-avoid">
                <div className="grid gap-3 border-b bg-slate-50 p-3 md:grid-cols-[minmax(150px,1fr)_auto] md:items-center">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cible {target.number}</p>
                    <h3 className="font-bold">{target.name}</h3>
                    {target.componentCount > 1 && <p className="text-xs text-slate-600">{target.componentCount} composants de comptabilisation</p>}
                  </div>
                </div>
                <div className="divide-y">
                  {target.lanes.map((lane) => {
                    const entries = laneShots(lane);
                    const lanePoints = calculateTargetLaneScore(target.scoreAggregation, targetLanes, lane, pointsFor);
                    const laneSpots = entries.filter((shot) => shot.isSpot).length;
                    const normalizedFormatIdentity = [format?.code, format?.name, rulesetSnapshot?.rulesetName]
                      .join(" ").toLocaleLowerCase("fr").replace(/[\s_]+/g, "-");
                    const isAnimalRound = normalizedFormatIdentity.includes("animal-round");
                    const isTwoShoot = normalizedFormatIdentity.includes("two-shoot");
                    const zoneCode = (zone: SnapshotZone) => zone.code.trim().toLocaleUpperCase("fr").replace(/[\s-]+/g, "_");
                    const laneZones = selectTrainingScoreZones(
                      zones,
                      lane.targetTypeId,
                      format,
                      rulesetSnapshot?.rulesetName,
                    ).filter((zone): zone is SnapshotZone => typeof zone.id === "string")
                      .filter((zone) => Array.from(
                        { length: lane.arrowsAllowed },
                        (_, index) => pointsForZone(lane, index + 1, zone.id),
                      ).some((points) => points > 0));
                    return (
                      <div key={lane.id} className="grid gap-3 p-3 lg:grid-cols-[minmax(130px,0.7fr)_minmax(0,3fr)_minmax(110px,0.5fr)] lg:items-center">
                        <div>
                          <h4 className="text-sm font-semibold">{lane.title}</h4>
                          <p className="text-xs text-slate-500">{lanePoints} pt · {laneSpots} spot(s)</p>
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                          {Array.from({ length: lane.arrowsAllowed }, (_, index) => {
                            const number = index + 1;
                            const sequenceNumber = scoringArrowNumber(lane, number);
                            const entry = shotFor(lane, number);
                            const value = entry?.result === "miss" ? "__MISS__" : entry?.result === "not_shot" ? "" : entry?.hitZoneId ?? "";
                            return (
                              <div key={number} className="min-w-0 rounded-md border bg-slate-50 p-2">
                                <p className="mb-2 text-xs font-bold text-slate-700">Flèche {sequenceNumber}</p>
                                <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Score de la flèche ${sequenceNumber}`}>
                                  <label className="flex items-center gap-1 rounded border bg-white px-2 py-1 text-xs">
                                    <input type="radio" name={`shot-${lane.id}-${number}`} value="__MISS__" checked={value === "__MISS__"} disabled={!editable || !format || saving} onChange={() => void persistShot(lane, number, "__MISS__")} />
                                    Miss · 0
                                  </label>
                                  {laneZones.filter((zone) => pointsForZone(lane, number, zone.id) > 0).map((zone) => (
                                    <label key={zone.id} className="flex items-center gap-1 rounded border bg-white px-2 py-1 text-xs">
                                      <input type="radio" name={`shot-${lane.id}-${number}`} value={zone.id} checked={value === zone.id} disabled={!editable || !format || saving} onChange={() => void persistShot(lane, number, zone.id)} />
                                      <span>{zoneCode(zone) === "WOUND" || zoneCode(zone) === "WOUNDED" ? "Wound" : zoneCode(zone) === "VITAL_KILL" ? "Vital kill" : zoneCode(zone) === "TWO_KILL" || zoneCode(zone) === "KILL" ? "Kill" : zone.name} · {pointsForZone(lane, number, zone.id)} pt</span>
                                    </label>
                                  ))}
                                </div>
                                {(isAnimalRound || isTwoShoot) && (
                                  <label className="mt-2 inline-flex items-center gap-1 text-xs">
                                    <input type="checkbox" checked={Boolean(entry?.isSpot)} disabled={!editable || !entry || entry.result !== "hit" || !entry.hitZoneId || !isMaximumScoringZone(lane, number, entry.hitZoneId) || saving} onChange={(event) => void toggleSpot(lane, number, event.target.checked)} />
                                    Spot
                                  </label>
                                )}
                                <p className="mt-1 text-xs font-semibold text-slate-600">{entry?.result === "not_shot" ? "—" : entry ? `${pointsFor(lane, entry)} pt` : "—"}</p>
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex items-center justify-start gap-2 text-sm lg:justify-end">
                          <span className="text-slate-500">Sous-total</span>
                          <strong>{lanePoints} pt</strong>
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t bg-slate-50 p-3">
                  <p className="text-sm font-semibold">Score cible : {targetPoints} pt · Cumul : {cumulativeScore} pt · {targetSpots} spot(s)</p>
                  {targetValidated ? <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800" aria-label={`Cible ${target.number} validée`}>✓ Validée</span>
                    : editable ? <button type="button" onClick={() => void validateTarget(target.id)} disabled={saving} className="rounded-lg border border-emerald-700 px-3 py-1 text-sm font-semibold text-emerald-800 hover:bg-emerald-50 disabled:opacity-50">Valider la cible</button>
                      : <span className="text-xs text-gray-500">Non validée</span>}
                </div>
              </div>
            );
          })}
        </section>

        <section className="rounded-lg border-2 border-gray-800 p-4">
          <div className="flex flex-wrap items-center justify-between gap-4"><h2 className="text-lg font-bold">TOTAL</h2><p className="text-2xl font-bold">{totals.score} points</p></div>
          <div className="mt-2 grid gap-2 text-right text-sm sm:grid-cols-3"><p>{totals.targetsShot} cible(s) au parcours</p><p>{totals.arrowsShot} flèche(s) tirée(s)</p><p className="font-semibold">{totals.spotCount} spot(s)</p></div>
          <p className="mt-2 text-xs text-gray-500">Une flèche laissée vide n’est pas comptée comme une flèche manquée (0 point). Les spots sont comptés séparément et n’ajoutent aucun point.</p>
        </section>
      </article>
    </main>
  );
}

export default function IndividualScoreSheetPage() {
  return <Suspense fallback={<main className="mx-auto max-w-5xl p-6"><p className="text-gray-600">Chargement de la feuille de marque…</p></main>}><IndividualScoreSheetContent /></Suspense>;
}
