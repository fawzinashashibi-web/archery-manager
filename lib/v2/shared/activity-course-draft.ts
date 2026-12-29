import type { ActivityCourseSnapshot, ActivityTargetSnapshot, ActivityRulesetSnapshot, ShootingFormatSnapshot, ActivityTargetCompositeType } from "@/lib/models";
import { resolveMaximumShootingUnits, resolveMaximumTotalArrows } from "@/lib/data/shooting-configuration";

export type TrainingCourseRulePreset = "animal-round" | "two-shoot-fftl" | "two-shoot-ffta";
export type TrainingCourseRegulation = "amical" | "fed-fftl" | "fed-ffta";
export type TrainingCourseComponentDraft = {
  name: string;
  positionCode: string;
  arrowsAllowed: number | "";
  photoPath?: string;
};
export type TrainingCourseTargetDraft = {
  name: string;
  /** Client-only confirmation state; the snapshot builder deliberately omits it. */
  validated?: boolean;
  category?: string;
  distanceYards?: number;
  targetTypeId?: string;
  targetConfigurationId?: string;
  kind: "simple" | "composite";
  compositeType?: ActivityTargetCompositeType;
  positionCodes: string[];
  arrowsAllowed: number | "";
  stopAfterScoringHit: "" | boolean;
  scoreAggregation: "" | "sum" | "first_hit";
  spotCountingEnabled?: "" | boolean;
  maxSpotsPerComponent?: number | "";
  components: TrainingCourseComponentDraft[];
  photoPath?: string;
};
export type ActivityCourseDraft = {
  activityId: string;
  activityDate: string;
  courseId: string;
  courseName: string;
  courseDescription?: string;
  courseOrder: number;
  targetMode: "fixed" | "open";
  targetCount?: number;
  targetStartNumber?: number;
  regulation: TrainingCourseRegulation;
  rulePreset?: TrainingCourseRulePreset;
  rulesetTemplateSnapshot?: ActivityRulesetSnapshot;
  shootingFormatId?: string;
  scoringCategoryId?: string;
  targets: TrainingCourseTargetDraft[];
};

export type TrainingCourseDraft = Omit<ActivityCourseDraft, "activityId" | "activityDate"> & {
  sessionId: string;
  sessionDate: string;
};

const CREATED_AT = "2026-01-01T00:00:00.000Z";
const TARGET_TYPE_ID = "seed-target-type-3d";
const TARGET_CONFIGURATION_ID = "seed-target-configuration-3d-generic";
const CATEGORY_IDS: Record<TrainingCourseRulePreset, string> = {
  "animal-round": "seed-category-seed-ruleset-ifaa-animal-round",
  "two-shoot-fftl": "seed-category-seed-ruleset-two-shoot",
  "two-shoot-ffta": "seed-category-seed-ruleset-two-shoot-ffta",
};
const RULESET: Record<TrainingCourseRulePreset, { id: string; name: string; federationId: string; version: string }> = {
  "animal-round": { id: "seed-ruleset-ifaa-animal-round", name: "IFAA Animal Round", federationId: "fed-fftl", version: "V1" },
  "two-shoot-fftl": { id: "seed-ruleset-two-shoot", name: "Two-shoot FFTL", federationId: "fed-fftl", version: "V1" },
  "two-shoot-ffta": { id: "seed-ruleset-two-shoot-ffta", name: "Two-shoot FFTA", federationId: "fed-ffta", version: "V1" },
};

function makeFormat(preset: TrainingCourseRulePreset): ShootingFormatSnapshot {
  if (preset === "animal-round") return {
    id: "seed-format-ifaa-animal-round", code: "IFAA_ANIMAL_ROUND", name: "Animal Round",
    description: "Jusqu'à 3 flèches successives sur une unité ; première flèche marquante comptabilisée.",
    arrowsPerShootingUnit: 3, arrowsMode: "up_to", stopAfterScoringHit: true,
    scoreAggregation: "first_hit", spotCounting: { enabled: true },
    arrowScoringOverrides: [
      { shotNumber: 2, targetZoneId: "seed-zone-animal-kill", points: 16 },
      { shotNumber: 2, targetZoneId: "seed-zone-animal-wound", points: 14 },
      { shotNumber: 3, targetZoneId: "seed-zone-animal-kill", points: 12 },
      { shotNumber: 3, targetZoneId: "seed-zone-animal-wound", points: 10 },
    ],
    additionalRules: {
      maxComponents: 3, maxShootingUnits: 3, maxTotalArrows: 3,
      shootingUnitArrowDistribution: { singleUnit: 3, multipleUnits: 1 },
      componentArrowDistribution: { oneComponent: "up_to_3_successive_arrows", twoComponents: "one_arrow_per_component", threeComponents: "one_arrow_per_component" },
    },
  };
  if (preset === "two-shoot-fftl") return {
    id: "seed-format-two-shoot", code: "TWO_SHOOT_FFTL", name: "Two-shoot FFTL",
    description: "Deux flèches au total, scores additionnés selon le barème FFTL.",
    arrowsPerShootingUnit: 2, arrowsMode: "fixed", stopAfterScoringHit: false,
    scoreAggregation: "sum", spotCounting: { enabled: true },
    additionalRules: {
      maxComponents: 2, maxShootingUnits: 2, maxTotalArrows: 2,
      shootingUnitArrowDistribution: { singleUnit: 2, multipleUnits: 1 },
      componentArrowDistribution: { oneComponent: "two_arrows_on_component", twoComponents: "one_arrow_per_component" },
    },
  };
  return {
    id: "seed-format-two-shoot-ffta", code: "TWO_SHOOT_FFTA", name: "Two-shoot FFTA",
    description: "Deux flèches au total ; barème différencié selon le rang de la flèche.",
    arrowsPerShootingUnit: 2, arrowsMode: "fixed", stopAfterScoringHit: false,
    scoreAggregation: "sum", spotCounting: { enabled: true },
    arrowScoringOverrides: [
      { shotNumber: 2, targetZoneId: "seed-zone-two-vital-kill", points: 15 },
      { shotNumber: 2, targetZoneId: "seed-zone-two-kill", points: 15 },
      { shotNumber: 2, targetZoneId: "seed-zone-two-wounded", points: 10 },
    ],
    additionalRules: {
      maxComponents: 2, maxShootingUnits: 2, maxTotalArrows: 2,
      shootingUnitArrowDistribution: { singleUnit: 2, multipleUnits: 1 },
      componentArrowDistribution: { oneComponent: "two_arrows_on_component", twoComponents: "one_arrow_per_component" },
    },
  };
}

export function createTrainingPresetRulesetSnapshot(
  preset: TrainingCourseRulePreset,
  courseId = "personal-format-library",
  activityDate = new Date().toISOString().slice(0, 10),
  regulation: TrainingCourseRegulation = preset === "two-shoot-ffta" ? "fed-ffta" : "fed-fftl",
): ActivityRulesetSnapshot {
  return buildRulesetSnapshot(preset, courseId, activityDate, regulation);
}

export function getTrainingPresetScoringZones(preset: TrainingCourseRulePreset) {
  const regulation: TrainingCourseRegulation = preset === "two-shoot-ffta" ? "fed-ffta" : "fed-fftl";
  const snapshot = buildRulesetSnapshot(preset, "preview-course", "2026-01-01", regulation);
  const rules = snapshot.configuration.scoringRules;
  const format = snapshot.configuration.shootingFormats?.[0];
  return snapshot.configuration.targetZones.map((zone) => ({
    id: zone.id!,
    code: zone.code,
    name: zone.name,
    isSpot: Boolean(zone.isSpot),
    points: rules.find((rule) => rule.targetZoneId === zone.id)?.points ?? 0,
    arrowOverrides: (format?.arrowScoringOverrides ?? []).filter((item) => item.targetZoneId === zone.id),
  }));
}

function buildRulesetSnapshot(preset: TrainingCourseRulePreset, courseId: string, activityDate: string, regulation: TrainingCourseRegulation): ActivityRulesetSnapshot {
  const baseRuleset = RULESET[preset];
  const ruleset = regulation === "amical" ? { id: "training-amical-" + preset, name: "Amical", version: baseRuleset.version, federationId: undefined } : { ...baseRuleset, federationId: regulation };
  const categoryId = regulation === "amical" ? "training-amical-category-" + preset : CATEGORY_IDS[preset];
  const animal = preset === "animal-round";
  const zones = animal
    ? [
        { id: "seed-zone-animal-kill", targetTypeId: TARGET_TYPE_ID, code: "KILL", name: "Kill", order: 1 },
        { id: "seed-zone-animal-wound", targetTypeId: TARGET_TYPE_ID, code: "WOUND", name: "Wound", order: 2 },
        { id: "seed-zone-animal-miss", targetTypeId: TARGET_TYPE_ID, code: "MISS", name: "Miss", order: 3 },
        { id: "seed-zone-spot", targetTypeId: TARGET_TYPE_ID, code: "SPOT", name: "Spot", order: 4, isSpot: true },
      ]
    : [
        { id: "seed-zone-two-vital-kill", targetTypeId: TARGET_TYPE_ID, code: "VITAL_KILL", name: "Vital Kill", order: 1 },
        { id: "seed-zone-two-kill", targetTypeId: TARGET_TYPE_ID, code: "TWO_KILL", name: "Kill", order: 2 },
        { id: "seed-zone-two-wounded", targetTypeId: TARGET_TYPE_ID, code: "WOUND", name: "Wound", order: 3 },
        { id: "seed-zone-two-miss", targetTypeId: TARGET_TYPE_ID, code: "MISS", name: "Miss", order: 4 },
        { id: "seed-zone-spot", targetTypeId: TARGET_TYPE_ID, code: "SPOT", name: "Spot", order: 5, isSpot: true },
      ];
  const points = preset === "animal-round"
    ? [["seed-zone-animal-kill", 20], ["seed-zone-animal-wound", 18]]
    : preset === "two-shoot-fftl"
      ? [["seed-zone-two-vital-kill", 10], ["seed-zone-two-kill", 8], ["seed-zone-two-wounded", 5]]
      : [["seed-zone-two-vital-kill", 20], ["seed-zone-two-kill", 20], ["seed-zone-two-wounded", 15]];
  const format = makeFormat(preset);
  return {
    id: crypto.randomUUID(), courseId, rulesetId: ruleset.id, rulesetName: ruleset.name,
    rulesetVersion: ruleset.version, federationId: ruleset.federationId, capturedAt: new Date().toISOString(),
    activityDate, scoringRuleValidity: "complete", createdAt: new Date().toISOString(),
    configuration: {
      categories: [{ id: categoryId, code: "ALL", name: "Toutes catégories", description: "Catégorie générique du référentiel d'entraînement." }],
      scoringRules: points.map(([targetZoneId, value], index) => ({
        id: `seed-${preset}-rule-${index + 1}`, categoryId, targetTypeId: TARGET_TYPE_ID,
        targetZoneId: String(targetZoneId), result: "hit" as const, points: Number(value),
      })),
      targetZones: zones,
      targetTypes: [{ id: TARGET_TYPE_ID, code: "TRAINING_3D", name: "Cible 3D", description: "Type générique de cible animalière 3D.", category: "3d" as const }],
      targetConfigurations: [{ id: "seed-target-configuration-3d-generic", targetTypeId: TARGET_TYPE_ID, code: "GENERIC_3D", name: "Configuration 3D générique", description: "Sans image ni dimensions imposées." }],
      shootingFormats: [format],
      additionalRules: { referenceKind: "training-preset", warning: "Référentiel de départ pour entraînement ; ne remplace pas un règlement fédéral officiel daté." },
    },
  };
}

/** Builds an independent, V1-shaped activity snapshot from an explicitly selected training preset. */
export function buildActivityCourseSnapshot(draft: ActivityCourseDraft): ActivityCourseSnapshot {
  const name = draft.courseName.trim();
  const description = draft.courseDescription?.trim() ?? "";
  if (!name || name.length > 160) throw new Error("Le nom du parcours doit contenir entre 1 et 160 caractères.");
  if (description.length > 4000) throw new Error("La description du parcours ne peut pas dépasser 4 000 caractères.");
  if (!draft.rulesetTemplateSnapshot && !draft.rulePreset) throw new Error("Choisissez un format de tir standard ou un format Free Format enregistré.");
  if (!draft.targets.length || draft.targets.length > 1000) throw new Error("Ajoutez entre 1 et 1 000 cibles au parcours.");
  if (draft.targetMode === "fixed" && (!Number.isInteger(draft.targetCount) || !draft.targetCount || draft.targetCount < 1 || draft.targetCount > 1000)) throw new Error("Indiquez un nombre de cibles prévu entre 1 et 1 000.");
  if (draft.targetMode === "fixed" && draft.targets.length > (draft.targetCount ?? 0)) throw new Error("Le nombre de cibles configurées dépasse le nombre prévu.");
  if (draft.targetMode === "fixed" && draft.targets.length !== (draft.targetCount ?? 0)) throw new Error("Renseignez toutes les cibles prévues avant de valider le parcours.");
  if (draft.targetStartNumber !== undefined && (!Number.isInteger(draft.targetStartNumber) || draft.targetStartNumber < 0 || draft.targetStartNumber + draft.targets.length > 1000)) throw new Error("Le numéro de départ des nouvelles cibles est invalide.");

  const sessionDate = /^\d{4}-\d{2}-\d{2}$/.test(draft.activityDate) ? new Date(`${draft.activityDate}T00:00:00.000Z`) : undefined;
  if (!sessionDate || Number.isNaN(sessionDate.getTime()) || sessionDate.toISOString().slice(0, 10) !== draft.activityDate) {
    throw new Error("La date de la séance est invalide.");
  }
  const createdAt = new Date().toISOString();
  const rulesetSnapshot: ActivityRulesetSnapshot = draft.rulesetTemplateSnapshot
    ? {
        ...draft.rulesetTemplateSnapshot,
        id: crypto.randomUUID(),
        courseId: draft.courseId,
        capturedAt: createdAt,
        activityDate: draft.activityDate,
        scoringRuleValidity: "complete",
        createdAt,
        configuration: structuredClone(draft.rulesetTemplateSnapshot.configuration),
      }
    : buildRulesetSnapshot(draft.rulePreset!, draft.courseId, draft.activityDate, draft.regulation);
  const format = rulesetSnapshot.configuration.shootingFormats?.find((item) => item.id === draft.shootingFormatId)
    ?? rulesetSnapshot.configuration.shootingFormats?.[0];
  if (!format) throw new Error("Le format de tir du référentiel est absent.");
  const maximumComponents = resolveMaximumShootingUnits(format);
  const maximumArrows = resolveMaximumTotalArrows(format);
  for (const [index, item] of draft.targets.entries()) {
    const componentCount = item.kind === "composite" ? item.components.length : 1;
    if (componentCount > maximumComponents) {
      throw new Error(`La cible ${index + 1} dépasse la limite de ${maximumComponents} composant(s) autorisée par le format ${format.name}.`);
    }
    const configuredArrows = item.kind === "composite"
      ? item.components.reduce((total, component) => total + (component.arrowsAllowed === "" ? 1 : component.arrowsAllowed), 0)
      : (item.arrowsAllowed === "" ? format.arrowsPerShootingUnit : item.arrowsAllowed);
    if (maximumArrows !== undefined && configuredArrows > maximumArrows) {
      throw new Error(`La cible ${index + 1} dépasse la limite de ${maximumArrows} flèche(s) autorisée par le format ${format.name}.`);
    }
  }
  const defaultTargetType = rulesetSnapshot.configuration.targetTypes?.find((type) => rulesetSnapshot.configuration.targetConfigurations?.some((item) => item.targetTypeId === type.id));
  const defaultTargetConfiguration = rulesetSnapshot.configuration.targetConfigurations?.find((item) => item.targetTypeId === defaultTargetType?.id);
  if (!defaultTargetType || !defaultTargetConfiguration) throw new Error("Le référentiel doit contenir au moins un type et une configuration de cible.");
  const categoryId = draft.scoringCategoryId ?? rulesetSnapshot.configuration.categories?.[0]?.id;
  if (categoryId && !rulesetSnapshot.configuration.categories?.some((category) => category.id === categoryId)) throw new Error("La catégorie choisie est absente du règlement.");
  const targets: ActivityTargetSnapshot[] = draft.targets.map((item, index) => {
    const selectedTargetType = rulesetSnapshot.configuration.targetTypes?.find((entry) => entry.id === item.targetTypeId) ?? defaultTargetType;
    const selectedTargetConfiguration = rulesetSnapshot.configuration.targetConfigurations?.find((entry) => entry.id === item.targetConfigurationId && entry.targetTypeId === selectedTargetType.id)
      ?? rulesetSnapshot.configuration.targetConfigurations?.find((entry) => entry.targetTypeId === selectedTargetType.id);
    if (!selectedTargetConfiguration) throw new Error(`La configuration de cible de la cible ${index + 1} est absente du règlement.`);
    const targetTypeSnapshot = { ...selectedTargetType, isActive: true, createdAt: CREATED_AT };
    const targetConfigurationSnapshot = { ...selectedTargetConfiguration, isActive: true, createdAt: CREATED_AT };
    const targetId = crypto.randomUUID();
    const positionCodes = [...new Set(item.positionCodes.map((code) => code.trim().toUpperCase()).filter(Boolean))];
    if (!positionCodes.length || positionCodes.length > 12 || positionCodes.some((code) => code.length > 8)) {
      throw new Error(`La cible ${index + 1} doit avoir entre 1 et 12 voies de comptabilisation (codes de 8 caractères maximum).`);
    }
    const positionIds = new Map(positionCodes.map((code) => [code, crypto.randomUUID()]));
    if (item.maxSpotsPerComponent !== undefined && item.maxSpotsPerComponent !== "" && (!Number.isInteger(item.maxSpotsPerComponent) || item.maxSpotsPerComponent < 1 || item.maxSpotsPerComponent > 12)) {
      throw new Error(`La limite de spots de la cible ${index + 1} doit être comprise entre 1 et 12.`);
    }
    if (item.arrowsAllowed !== "" && (!Number.isInteger(item.arrowsAllowed) || item.arrowsAllowed < 1 || item.arrowsAllowed > 12)) {
      throw new Error(`Le nombre de flèches autorisées sur la cible ${index + 1} doit être compris entre 1 et 12.`);
    }
    const isComposite = item.kind === "composite";
    if (isComposite && (!item.components.length || item.components.length > 20)) {
      throw new Error(`La cible composée ${index + 1} doit avoir entre 1 et 20 composants.`);
    }
    if (isComposite && item.components.some((component) => !positionIds.has(component.positionCode.trim().toUpperCase()))) {
      throw new Error(`Chaque composant de la cible composée ${index + 1} doit être associé à une voie existante.`);
    }
    if (isComposite && item.components.some((component) => component.arrowsAllowed !== "" && (!Number.isInteger(component.arrowsAllowed) || component.arrowsAllowed < 1 || component.arrowsAllowed > 12))) {
      throw new Error(`Le nombre de flèches autorisées par composant de la cible ${index + 1} doit être compris entre 1 et 12.`);
    }
    const target = isComposite
      ? { id: targetId, activityId: draft.activityId, courseId: draft.courseId, number: String((draft.targetStartNumber ?? 0) + index + 1), ...(item.name.trim() ? { name: item.name.trim() } : {}), ...(item.category ? { category: item.category } : {}), ...(item.distanceYards === undefined ? {} : { distanceYards: item.distanceYards }), kind: "composite" as const, compositeType: item.compositeType ?? "herd", ...(item.photoPath ? { photoPath: item.photoPath } : {}), createdAt }
      : { id: targetId, activityId: draft.activityId, courseId: draft.courseId, number: String((draft.targetStartNumber ?? 0) + index + 1), ...(item.name.trim() ? { name: item.name.trim() } : {}), ...(item.category ? { category: item.category } : {}), ...(item.distanceYards === undefined ? {} : { distanceYards: item.distanceYards }), kind: "simple" as const, targetTypeId: selectedTargetType.id, targetConfigurationId: selectedTargetConfiguration.id, ...(item.photoPath ? { photoPath: item.photoPath } : {}), createdAt };
    const components = isComposite ? item.components.map((componentDraft, componentIndex) => {
      const componentId = crypto.randomUUID();
      return {
        component: { id: componentId, activityTargetId: targetId, order: componentIndex + 1, targetTypeId: selectedTargetType.id, targetConfigurationId: selectedTargetConfiguration.id, name: componentDraft.name.trim(), ...(componentDraft.photoPath ? { photoPath: componentDraft.photoPath } : {}), createdAt },
        targetType: targetTypeSnapshot,
        targetConfiguration: targetConfigurationSnapshot,
      };
    }) : [];
    const positions = positionCodes.map((code, positionIndex) => ({
      id: positionIds.get(code)!, activityTargetId: targetId, order: positionIndex + 1, code,
      name: `Voie ${code}`, createdAt,
    }));
    const componentPositions = isComposite ? item.components.map((componentDraft, componentIndex) => ({
      id: crypto.randomUUID(),
      targetComponentId: components[componentIndex].component.id,
      targetPositionId: positionIds.get(componentDraft.positionCode.trim().toUpperCase())!,
      order: componentIndex + 1,
      ...(componentDraft.arrowsAllowed === "" ? {} : { arrowsAllowed: componentDraft.arrowsAllowed }),
      createdAt,
    })) : [];
    return {
      target,
      targetType: isComposite ? undefined : targetTypeSnapshot,
      targetConfiguration: isComposite ? undefined : targetConfigurationSnapshot,
      components,
      positions,
      componentPositions,
      shootingConfigurations: [{ configuration: {
        id: crypto.randomUUID(), activityTargetId: targetId, shootingFormatId: format.id,
        ...(item.arrowsAllowed === "" ? {} : { arrowsAllowed: item.arrowsAllowed }),
        ...(item.stopAfterScoringHit === "" ? {} : { stopAfterScoringHit: item.stopAfterScoringHit }),
        ...(item.scoreAggregation === "" ? {} : { scoreAggregation: item.scoreAggregation }),
        ...( (item.spotCountingEnabled === "" || item.spotCountingEnabled === undefined) && (item.maxSpotsPerComponent === "" || item.maxSpotsPerComponent === undefined) ? {} : {
          spotCounting: {
            ...(item.spotCountingEnabled === "" ? {} : { enabled: item.spotCountingEnabled }),
            ...(item.maxSpotsPerComponent === "" ? {} : { maxPerComponent: item.maxSpotsPerComponent }),
          },
        }),
        createdAt,
      } }],
    };
  });
  const course = {
    id: draft.courseId, activityId: draft.activityId, name, ...(description ? { description } : {}), order: draft.courseOrder, ...(draft.targetMode === "fixed" ? { targetsValidatedAt: createdAt } : {}),
    targetMode: draft.targetMode, ...(draft.targetMode === "fixed" ? { targetCount: draft.targetCount } : {}),
    rulesetId: rulesetSnapshot.rulesetId, rulesetVersion: rulesetSnapshot.rulesetVersion, rulesetSnapshotId: rulesetSnapshot.id,
    configurationSnapshotId: undefined, shootingFormatId: format.id,
    scoringCategoryId: categoryId, createdAt, updatedAt: createdAt,
  };
  return {
    id: crypto.randomUUID(), activityId: draft.activityId, courseId: draft.courseId,
    capturedAt: createdAt, createdAt, course, rulesetSnapshot, targets,
  };
}

