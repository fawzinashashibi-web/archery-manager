import type {
  Ruleset,
  RulesetCategory,
  ScoringRule,
  ShootingFormat,
  TargetConfiguration,
  TargetType,
  TargetZone,
} from "@/lib/models";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";

/**
 * Références de départ destinées aux entraînements V1.
 * Les identifiants sont stables et les enregistrements existants ne sont jamais
 * écrasés : les personnalisations de l'utilisateur restent prioritaires.
 *
 * Ces référentiels sont des configurations de départ. Ils ne prétendent
 * pas remplacer la publication officielle et datée des règlements fédéraux.
 */
const CREATED_AT = "2026-01-01T00:00:00.000Z";

const targetType: TargetType = {
  id: "seed-target-type-3d",
  code: "TRAINING_3D",
  name: "Cible 3D",
  description: "Type générique de cible animalière 3D pour les entraînements.",
  category: "3d",
  isActive: true,
  createdAt: CREATED_AT,
};

const targetConfiguration: TargetConfiguration = {
  id: "seed-target-configuration-3d-generic",
  targetTypeId: targetType.id,
  code: "GENERIC_3D",
  name: "Configuration 3D générique",
  description: "Configuration sans image ni dimensions imposées.",
  isActive: true,
  createdAt: CREATED_AT,
};

const zones: TargetZone[] = [
  { id: "seed-zone-animal-kill", targetTypeId: targetType.id, code: "KILL", name: "Kill", order: 1, createdAt: CREATED_AT },
  { id: "seed-zone-animal-wound", targetTypeId: targetType.id, code: "WOUND", name: "Wound", order: 2, createdAt: CREATED_AT },
  { id: "seed-zone-two-vital-kill", targetTypeId: targetType.id, code: "VITAL_KILL", name: "Vital Kill", order: 3, createdAt: CREATED_AT },
  { id: "seed-zone-two-kill", targetTypeId: targetType.id, code: "TWO_KILL", name: "Kill", order: 4, createdAt: CREATED_AT },
  { id: "seed-zone-two-wounded", targetTypeId: targetType.id, code: "WOUNDED", name: "Wounded", order: 5, createdAt: CREATED_AT },
  { id: "seed-zone-spot", targetTypeId: targetType.id, code: "SPOT", name: "Spot", description: "Zone de spot à compter séparément, sans points supplémentaires.", isSpot: true, order: 6, createdAt: CREATED_AT },
];

const rulesets: Ruleset[] = [
  {
    id: "seed-ruleset-ifaa-animal-round",
    name: "IFAA Animal Round",
    description: "Référentiel d'entraînement Animal Round : première flèche marquante, barème progressif selon le rang de la flèche.",
    type: "custom",
    status: "active",
    federationId: "fed-fftl",
    version: "V1",
    sourceLanguage: "en",
    createdAt: CREATED_AT,
  },
  {
    id: "seed-ruleset-two-shoot",
    name: "Two-shoot FFTL",
    description: "Référentiel d'entraînement Two-shoot FFTL : deux flèches comptabilisées et additionnées selon le barème FFTL.",
    type: "custom",
    status: "active",
    federationId: "fed-fftl",
    version: "V1",
    sourceLanguage: "en",
    createdAt: CREATED_AT,
  },
  {
    id: "seed-ruleset-two-shoot-ffta",
    name: "Two-shoot FFTA",
    description: "Deux flèches comptabilisées avec un barème différencié selon leur rang : première flèche 20/15, deuxième flèche 15/10.",
    type: "custom",
    status: "active",
    federationId: "fed-ffta",
    version: "V1",
    sourceLanguage: "fr",
    createdAt: CREATED_AT,
  },
];

const categories: RulesetCategory[] = rulesets.map((ruleset) => ({
  id: `seed-category-${ruleset.id}`,
  rulesetId: ruleset.id,
  code: "ALL",
  name: "Toutes catégories",
  description: "Catégorie générique utilisée pour les entraînements.",
  isActive: true,
  createdAt: CREATED_AT,
}));

const scoringRules: ScoringRule[] = [
  { id: "seed-animal-kill", rulesetId: rulesets[0].id, categoryId: categories[0].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-animal-kill", points: 20, createdAt: CREATED_AT },
  { id: "seed-animal-wound", rulesetId: rulesets[0].id, categoryId: categories[0].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-animal-wound", points: 18, createdAt: CREATED_AT },
  { id: "seed-animal-spot", rulesetId: rulesets[0].id, categoryId: categories[0].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-spot", points: 20, createdAt: CREATED_AT },
  { id: "seed-two-vital-kill", rulesetId: rulesets[1].id, categoryId: categories[1].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-two-vital-kill", points: 10, createdAt: CREATED_AT },
  { id: "seed-two-kill", rulesetId: rulesets[1].id, categoryId: categories[1].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-two-kill", points: 8, createdAt: CREATED_AT },
  { id: "seed-two-wounded", rulesetId: rulesets[1].id, categoryId: categories[1].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-two-wounded", points: 5, createdAt: CREATED_AT },
  { id: "seed-two-spot", rulesetId: rulesets[1].id, categoryId: categories[1].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-spot", points: 10, createdAt: CREATED_AT },
  { id: "seed-two-ffta-vital-kill", rulesetId: rulesets[2].id, categoryId: categories[2].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-two-vital-kill", points: 20, createdAt: CREATED_AT },
  { id: "seed-two-ffta-kill", rulesetId: rulesets[2].id, categoryId: categories[2].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-two-kill", points: 20, createdAt: CREATED_AT },
  { id: "seed-two-ffta-wounded", rulesetId: rulesets[2].id, categoryId: categories[2].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-two-wounded", points: 15, createdAt: CREATED_AT },
  { id: "seed-two-ffta-spot", rulesetId: rulesets[2].id, categoryId: categories[2].id, targetTypeId: targetType.id, targetZoneId: "seed-zone-spot", points: 20, createdAt: CREATED_AT },
];

const formats: ShootingFormat[] = [
  {
    id: "seed-format-ifaa-animal-round",
    rulesetId: rulesets[0].id,
    code: "IFAA_ANIMAL_ROUND",
    name: "Animal Round",
    description: "Un seul composant de comptabilisation : jusqu'à 3 flèches successives. Plusieurs composants : une flèche par composant, jusqu'à 3. Le premier impact marquant, quel que soit le composant, détermine le score et arrête le tir.",
    arrowsPerShootingUnit: 3,
    arrowsMode: "up_to",
    stopAfterScoringHit: true,
    scoreAggregation: "first_hit",
    spotCounting: { enabled: true },
    arrowScoringOverrides: [
      { shotNumber: 2, targetZoneId: "seed-zone-animal-kill", points: 16 },
      { shotNumber: 2, targetZoneId: "seed-zone-animal-wound", points: 14 },
      { shotNumber: 2, targetZoneId: "seed-zone-spot", points: 16 },
      { shotNumber: 3, targetZoneId: "seed-zone-animal-kill", points: 12 },
      { shotNumber: 3, targetZoneId: "seed-zone-animal-wound", points: 10 },
      { shotNumber: 3, targetZoneId: "seed-zone-spot", points: 12 },
    ],
    additionalRules: {
      maxComponents: 3,
      maxShootingUnits: 3,
      maxTotalArrows: 3,
      shootingUnitArrowDistribution: { singleUnit: 3, multipleUnits: 1 },
      componentArrowDistribution: {
        oneComponent: "up_to_3_successive_arrows",
        twoComponents: "up_to_2_arrows_in_sequence",
        threeComponents: "one_arrow_per_component",
      },
    },
    isActive: true,
    createdAt: CREATED_AT,
  },
  {
    id: "seed-format-two-shoot",
    rulesetId: rulesets[1].id,
    code: "TWO_SHOOT_FFTL",
    name: "Two-shoot FFTL",
    description: "Exactement 2 flèches au total : deux sur un seul composant, ou une sur chacun de deux composants. Les deux scores sont additionnés selon le barème FFTL.",
    arrowsPerShootingUnit: 2,
    arrowsMode: "fixed",
    stopAfterScoringHit: false,
    scoreAggregation: "sum",
    spotCounting: { enabled: true },
    additionalRules: {
      maxComponents: 2,
      maxShootingUnits: 2,
      maxTotalArrows: 2,
      shootingUnitArrowDistribution: { singleUnit: 2, multipleUnits: 1 },
      componentArrowDistribution: {
        oneComponent: "two_arrows_on_component",
        twoComponents: "one_arrow_per_component",
      },
    },
    isActive: true,
    createdAt: CREATED_AT,
  },
  {
    id: "seed-format-two-shoot-ffta",
    rulesetId: rulesets[2].id,
    code: "TWO_SHOOT_FFTA",
    name: "Two-shoot FFTA",
    description: "Exactement 2 flèches au total : deux sur un seul composant, ou une sur chacun de deux composants. Première flèche : Kill/Vital Kill 20 points, Wounded 15 ; deuxième : Kill/Vital Kill 15, Wounded 10.",
    arrowsPerShootingUnit: 2,
    arrowsMode: "fixed",
    stopAfterScoringHit: false,
    scoreAggregation: "sum",
    spotCounting: { enabled: true },
    arrowScoringOverrides: [
      { shotNumber: 2, targetZoneId: "seed-zone-two-vital-kill", points: 15 },
      { shotNumber: 2, targetZoneId: "seed-zone-two-kill", points: 15 },
      { shotNumber: 2, targetZoneId: "seed-zone-two-wounded", points: 10 },
      { shotNumber: 2, targetZoneId: "seed-zone-spot", points: 15 },
    ],
    additionalRules: {
      maxComponents: 2,
      maxShootingUnits: 2,
      maxTotalArrows: 2,
      shootingUnitArrowDistribution: { singleUnit: 2, multipleUnits: 1 },
      componentArrowDistribution: {
        oneComponent: "two_arrows_on_component",
        twoComponents: "one_arrow_per_component",
      },
    },
    isActive: true,
    createdAt: CREATED_AT,
  },
];

export async function ensureTrainingReferenceDataSeeded(): Promise<void> {
  const stores = [
    "rulesets",
    "rulesetCategories",
    "targetTypes",
    "targetConfigurations",
    "targetZones",
    "scoringRules",
    "shootingFormats",
  ] as const;

  await withAppTransaction(stores, "readwrite", async (tx) => {
    const insertMissing = async <T extends { id: string }>(storeName: (typeof stores)[number], records: T[]) => {
      const store = tx.objectStore(storeName);
      for (const item of records) {
        const existing = await requestToPromise(store.get(item.id));
        if (!existing) await requestToPromise(store.put(item));
      }
    };

    await insertMissing("rulesets", rulesets);
    // Les référentiels initiaux de tir sont rattachés à la fédération dont ils suivent le cadre.
    // La mise à niveau ne remplace jamais une fédération choisie explicitement par l’utilisateur.
    const rulesetStore = tx.objectStore("rulesets");
    for (const required of rulesets) {
      const existing = await requestToPromise(rulesetStore.get(required.id)) as Ruleset | undefined;
      if (existing && !existing.federationId && required.federationId) {
        await requestToPromise(rulesetStore.put({ ...existing, federationId: required.federationId }));
      }
    }
    await insertMissing("rulesetCategories", categories);
    await insertMissing("targetTypes", [targetType]);
    await insertMissing("targetConfigurations", [targetConfiguration]);
    await insertMissing("targetZones", zones);
    await insertMissing("scoringRules", scoringRules);
    await insertMissing("shootingFormats", formats);

    // Upgrade only the known earlier seed shape; keep all user-added metadata and custom values.
    const formatStore = tx.objectStore("shootingFormats");
    const metadataKeys = ["maxComponents", "maxShootingUnits", "maxTotalArrows", "shootingUnitArrowDistribution", "componentArrowDistribution"] as const;
    const legacyDescriptions: Record<string, string> = {
      "seed-format-ifaa-animal-round": "Une unité de tir : jusqu'à 3 flèches successives. Plusieurs unités composant-position : une flèche par unité, jusqu'à 3. Arrêt dès la première flèche marquante ; seule cette première flèche est comptée.",
      "seed-format-two-shoot": "Exactement 2 flèches : deux sur une unité de tir, ou une par unité lorsque deux unités composant-position sont configurées. Les deux scores sont additionnés selon le barème FFTL.",
      "seed-format-two-shoot-ffta": "Exactement 2 flèches : deux sur une unité de tir, ou une par unité lorsque deux unités composant-position sont configurées. Première flèche : Kill/Vital Kill 20 points, Wounded 15 ; deuxième : Kill/Vital Kill 15, Wounded 10.",
    };
    for (const required of formats) {
      const existing = await requestToPromise(formatStore.get(required.id)) as ShootingFormat | undefined;
      if (!existing) continue;
      const mergedRules = { ...(existing.additionalRules ?? {}) };
      let changed = false;
      if (existing.description === legacyDescriptions[required.id]) changed = true;
      for (const key of metadataKeys) {
        if (mergedRules[key] === undefined && required.additionalRules?.[key] !== undefined) {
          mergedRules[key] = required.additionalRules[key];
          changed = true;
        }
      }
      const isLegacyTwoShoot = required.id === "seed-format-two-shoot" && existing.code === "TWO_SHOOT" && existing.name === "Two-shoot";
      const updated: ShootingFormat = {
        ...existing,
        ...(isLegacyTwoShoot ? { code: required.code, name: required.name } : {}),
        ...(changed ? { additionalRules: mergedRules, description: required.description } : {}),
      };
      if (isLegacyTwoShoot || changed) await requestToPromise(formatStore.put(updated));
    }

    const rulesetStore = tx.objectStore("rulesets");
    const requiredTwoShootRuleset = rulesets.find((item) => item.id === "seed-ruleset-two-shoot");
    if (requiredTwoShootRuleset) {
      const existing = await requestToPromise(rulesetStore.get(requiredTwoShootRuleset.id)) as Ruleset | undefined;
      if (existing?.name === "Two-shoot") {
        await requestToPromise(rulesetStore.put({ ...existing, name: requiredTwoShootRuleset.name, description: requiredTwoShootRuleset.description }));
      }
    }
  });
}
