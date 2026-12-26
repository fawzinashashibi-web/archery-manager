import type {
  Activity,
  ActivityCourse,
  ActivityCourseSnapshot,
  ActivityRulesetSnapshot,
  ActivityTarget,
  ActivityTargetComponent,
  ActivityTargetComponentPosition,
  ActivityTargetPosition,
  ActivityTargetShootingConfiguration,
  Ruleset,
  ScoreSheet,
  ShotRecord,
  RulesetCategory,
  ScoringRule,
  ShootingFormat,
  TargetConfiguration,
  TargetType,
  TargetZone,
} from "@/lib/models";
import { captureLegacyLocalStorageOnce, readCapturedLegacyValue, type LegacyLocalStorageKey } from "@/lib/data/legacy-migration";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import { ensureActivityDataReady, getActivity } from "@/lib/data/activity-service";
import { getAllRecords, getRecordByKey, getRecordsByIndex } from "@/lib/data/repository";
import type { AppStoreName } from "@/lib/data/database-schema";
import { getLocalCalendarDate, isDateWithinValidityPeriod } from "@/lib/models/activity-ruleset-snapshot";
import { ensureTrainingReferenceDataSeeded } from "@/lib/data/training-reference-seed";

/**
 * Génère un identifiant compatible avec les navigateurs mobiles en HTTP local.
 * randomUUID() n'est pas disponible dans tous les contextes HTTP non sécurisés,
 * alors que getRandomValues() reste utilisable sur les navigateurs concernés.
 */
function createCourseId(): string {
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

const COURSE_MIGRATION_KEY = "lot3-course-configuration-v1";
const COURSE_STORES: AppStoreName[] = [
  "activities", "activityCourses", "activityCourseSnapshots", "activityTargets",
  "activityTargetComponents", "activityTargetPositions", "activityTargetComponentPositions",
  "activityTargetShootingConfigurations", "activityRulesetSnapshots", "scoreSheets", "shotRecords",
  "rulesets", "rulesetCategories", "scoringRules", "shootingFormats", "targetTypes",
  "targetConfigurations", "targetZones", "mediaAssets", "legacyCollections", "metadata",
];

export type ActivityCourseData = {
  courses: ActivityCourse[];
  targets: ActivityTarget[];
  components: ActivityTargetComponent[];
  positions: ActivityTargetPosition[];
  componentPositions: ActivityTargetComponentPosition[];
  shootingConfigurations: ActivityTargetShootingConfiguration[];
  snapshots: ActivityCourseSnapshot[];
  rulesetSnapshots: ActivityRulesetSnapshot[];
};

let readinessPromise: Promise<void> | null = null;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function legacyArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function orderBy<T>(items: T[], key: (item: T) => number): T[] {
  return items.slice().sort((a, b) => key(a) - key(b));
}

type LegacyScoreSheetReference = { courseId?: string; courseSnapshotId?: string; scoreEntries?: Array<{ targetId?: string; componentIndex?: number }> };

function readLegacyScoreSheets(): LegacyScoreSheetReference[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem("archery-manager-score-sheets");
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(record) as LegacyScoreSheetReference[] : [];
  } catch {
    throw new Error("Les anciennes feuilles de marque ne sont pas un JSON valide ; la configuration est verrouillée pour préserver leurs données.");
  }
}

function asCourse(value: unknown, now: string): ActivityCourse | undefined {
  if (!record(value)) return undefined;
  const id = text(value.id);
  const activityId = text(value.activityId);
  const name = text(value.name);
  if (!id || !activityId || !name) return undefined;
  const order = Number(value.order);
  return {
    id, activityId, name,
    description: text(value.description),
    order: Number.isInteger(order) && order > 0 ? order : 1,
    targetMode: value.targetMode === "open" ? "open" : "fixed",
    targetCount: Number.isInteger(Number(value.targetCount)) && Number(value.targetCount) > 0 ? Number(value.targetCount) : undefined,
    validatedTargetCount: Number.isInteger(Number(value.validatedTargetCount)) && Number(value.validatedTargetCount) > 0 ? Number(value.validatedTargetCount) : undefined,
    targetCountValidatedAt: text(value.targetCountValidatedAt),
    rulesetId: text(value.rulesetId),
    rulesetVersion: text(value.rulesetVersion),
    regulationType: value.regulationType === "friendly" ? "friendly" : value.regulationType === "federation" ? "federation" : undefined,
    rulesetSnapshotId: text(value.rulesetSnapshotId),
    shootingFormatId: text(value.shootingFormatId),
    configurationSnapshotId: text(value.configurationSnapshotId),
    createdAt: text(value.createdAt) ?? now,
    updatedAt: text(value.updatedAt),
  };
}

function asTarget(value: unknown, course: ActivityCourse, now: string): ActivityTarget | undefined {
  if (!record(value) || text(value.courseId) !== course.id) return undefined;
  const id = text(value.id);
  const number = value.number === undefined ? undefined : String(value.number).trim();
  const rawKind = value.kind;
  const kind = rawKind === "simple" || rawKind === "composite"
    ? rawKind
    : value.isComposite === true ? "composite" : "simple";
  const targetTypeId = text(value.targetTypeId);
  if (!id || !number || (kind === "simple" && !targetTypeId)) return undefined;
  const base = {
    id,
    activityId: course.activityId,
    courseId: course.id,
    number,
    name: text(value.name),
    targetConfigurationId: text(value.targetConfigurationId),
    imageAssetId: text(value.imageAssetId),
    category: (value.category === "Groupe I" || value.category === "Groupe II" || value.category === "Groupe III" || value.category === "Groupe IV" ? value.category : undefined) as ActivityTarget["category"],
    distanceYards: Number.isFinite(Number(value.distanceYards)) && Number(value.distanceYards) > 0 ? Number(value.distanceYards) : undefined,
    createdAt: text(value.createdAt) ?? now,
    updatedAt: text(value.updatedAt),
  };
  if (kind === "simple") return { ...base, kind, targetTypeId: targetTypeId! };
  const compositeType = value.compositeType;
  return {
    ...base,
    kind,
    targetTypeId,
    compositeType: compositeType === "herd" || compositeType === "field" || compositeType === "hunter" || compositeType === "other"
      ? compositeType : undefined,
  };
}

function legacyShootingFormat(value: unknown, now: string): ShootingFormat | undefined {
  if (!record(value)) return undefined;
  const id = text(value.id);
  const rulesetId = text(value.rulesetId);
  const name = text(value.name);
  if (!id || !rulesetId || !name) return undefined;
  const rawOverrides = Array.isArray(value.arrowScoringOverrides) ? value.arrowScoringOverrides : value.scoreOverrides;
  const overrides = Array.isArray(rawOverrides) ? rawOverrides.flatMap((item) => {
    if (!record(item)) return [];
    const shotNumber = Number(item.shotNumber);
    const targetZoneId = text(item.targetZoneId);
    const points = Number(item.points);
    return Number.isInteger(shotNumber) && targetZoneId && Number.isFinite(points)
      ? [{ shotNumber, targetZoneId, points }] : [];
  }) : [];
  const rawSpot = record(value.spotCounting) ? value.spotCounting : undefined;
  return {
    id,
    rulesetId,
    code: text(value.code) ?? id,
    name,
    description: text(value.description),
    arrowsPerShootingUnit: Number(value.arrowsPerShootingUnit ?? value.arrowsPerTarget) || 1,
    arrowsMode: value.arrowsMode === "up_to" ? "up_to" : "fixed",
    stopAfterScoringHit: value.stopAfterScoringHit === true,
    // Les anciennes valeurs highest/custom ne correspondent à aucune règle prise en charge : retour à la somme.
    scoreAggregation: value.scoreAggregation === "first_hit" ? "first_hit" : "sum",
    spotCounting: {
      enabled: rawSpot ? rawSpot.enabled === true : value.spotCountingEnabled === true,
      maxPerComponent: rawSpot && Number.isInteger(Number(rawSpot.maxPerComponent)) ? Number(rawSpot.maxPerComponent) : undefined,
    },
    arrowScoringOverrides: overrides,
    additionalRules: record(value.additionalRules) ? value.additionalRules : undefined,
    isActive: value.isActive !== false,
    createdAt: text(value.createdAt) ?? now,
    updatedAt: text(value.updatedAt),
  };
}

function legacyTargetType(value: unknown, now: string): TargetType | undefined {
  if (!record(value)) return undefined;
  const id = text(value.id);
  const name = text(value.name);
  if (!id || !name) return undefined;
  const category = value.category === "3d" || value.category === "paper" ? value.category : "other";
  return { id, code: text(value.code) ?? id, name, description: text(value.description), category, federationId: text(value.federationId), rulesetId: text(value.rulesetId), isActive: value.isActive !== false, createdAt: text(value.createdAt) ?? now, updatedAt: text(value.updatedAt) };
}

function legacyTargetConfiguration(value: unknown, now: string): TargetConfiguration | undefined {
  if (!record(value)) return undefined;
  const id = text(value.id);
  const targetTypeId = text(value.targetTypeId);
  const name = text(value.name);
  if (!id || !targetTypeId || !name) return undefined;
  const width = Number(value.width);
  const height = Number(value.height);
  const dimensionUnit: TargetConfiguration["dimensionUnit"] =
    value.dimensionUnit === "mm" || value.dimensionUnit === "cm" || value.dimensionUnit === "m" || value.dimensionUnit === "inch"
      ? value.dimensionUnit
      : undefined;
  return {
    id,
    targetTypeId,
    code: text(value.code) ?? id,
    name,
    description: text(value.description),
    imageUrl: text(value.imageUrl),
    imageAssetId: text(value.imageAssetId),
    width: Number.isFinite(width) && width > 0 ? width : undefined,
    height: Number.isFinite(height) && height > 0 ? height : undefined,
    dimensionUnit,
    properties: record(value.properties) ? value.properties : undefined,
    isActive: value.isActive !== false,
    createdAt: text(value.createdAt) ?? now,
    updatedAt: text(value.updatedAt),
  };
}

function legacyTargetZone(value: unknown, now: string): TargetZone | undefined {
  if (!record(value)) return undefined;
  const id = text(value.id); const targetTypeId = text(value.targetTypeId); const code = text(value.code); const name = text(value.name);
  if (!id || !targetTypeId || !code || !name) return undefined;
  return { id, targetTypeId, code, name, description: text(value.description), isSpot: value.isSpot === true, order: Number.isInteger(Number(value.order)) && Number(value.order) > 0 ? Number(value.order) : 1, createdAt: text(value.createdAt) ?? now, updatedAt: text(value.updatedAt) };
}

function legacyRulesetCategory(value: unknown, now: string): RulesetCategory | undefined {
  if (!record(value)) return undefined;
  const id = text(value.id); const rulesetId = text(value.rulesetId); const name = text(value.name);
  if (!id || !rulesetId || !name) return undefined;
  return { id, rulesetId, code: text(value.code) ?? id, name, description: text(value.description), criteria: record(value.criteria) ? value.criteria : undefined, effectiveFrom: text(value.effectiveFrom), effectiveTo: text(value.effectiveTo), isActive: value.isActive !== false, createdAt: text(value.createdAt) ?? now, updatedAt: text(value.updatedAt) };
}

function legacyScoringRule(value: unknown, now: string): ScoringRule | undefined {
  if (!record(value)) return undefined;
  const id = text(value.id); const rulesetId = text(value.rulesetId); const categoryId = text(value.categoryId); const targetTypeId = text(value.targetTypeId); const targetZoneId = text(value.targetZoneId); const points = Number(value.points);
  if (!id || !rulesetId || !categoryId || !targetTypeId || !targetZoneId || !Number.isFinite(points)) return undefined;
  return { id, rulesetId, categoryId, targetTypeId, targetZoneId, points, effectiveFrom: text(value.effectiveFrom), effectiveTo: text(value.effectiveTo), createdAt: text(value.createdAt) ?? now, updatedAt: text(value.updatedAt) };
}

function legacyRulesetSnapshot(value: unknown, now: string): ActivityRulesetSnapshot | undefined {
  if (!record(value)) return undefined;
  const id = text(value.id); const courseId = text(value.courseId); const rulesetId = text(value.rulesetId);
  if (!id || !courseId || !rulesetId) return undefined;
  const configuration = record(value.configuration) ? value.configuration : {};
  const scoringRules = legacyArray(configuration.scoringRules).flatMap((raw) => {
    if (!record(raw)) return [];
    const categoryId = text(raw.categoryId); const targetTypeId = text(raw.targetTypeId); const points = Number(raw.points);
    if (!categoryId || !targetTypeId || !Number.isFinite(points)) return [];
    return [{ id: text(raw.id), categoryId, targetTypeId, targetZoneId: text(raw.targetZoneId), shotNumber: Number.isInteger(Number(raw.shotNumber)) ? Number(raw.shotNumber) : undefined, result: raw.result === "miss" ? "miss" as const : "hit" as const, points, effectiveFrom: text(raw.effectiveFrom), effectiveTo: text(raw.effectiveTo) }];
  });
  const targetZones = legacyArray(configuration.targetZones).flatMap((raw) => {
    if (!record(raw)) return [];
    const targetTypeId = text(raw.targetTypeId); const code = text(raw.code); const name = text(raw.name);
    if (!targetTypeId || !code || !name) return [];
    return [{ id: text(raw.id), targetTypeId, code, name, description: text(raw.description), order: Number(raw.order) || 1, isSpot: raw.isSpot === true }];
  });
  const targetTypes = legacyArray(configuration.targetTypes).flatMap((raw) => {
    if (!record(raw)) return [];
    const typeId = text(raw.id); const code = text(raw.code); const name = text(raw.name);
    if (!typeId || !code || !name) return [];
    const category: TargetType["category"] = raw.category === "3d" || raw.category === "paper" ? raw.category : "other";
    return [{ id: typeId, code, name, description: text(raw.description), category }];
  });
  const targetConfigurations = legacyArray(configuration.targetConfigurations).flatMap((raw) => {
    if (!record(raw)) return [];
    const configId = text(raw.id); const targetTypeId = text(raw.targetTypeId); const code = text(raw.code); const name = text(raw.name);
    if (!configId || !targetTypeId || !code || !name) return [];
    const width = Number(raw.width); const height = Number(raw.height);
    const dimensionUnit: TargetConfiguration["dimensionUnit"] = raw.dimensionUnit === "mm" || raw.dimensionUnit === "cm" || raw.dimensionUnit === "m" || raw.dimensionUnit === "inch" ? raw.dimensionUnit : undefined;
    return [{ id: configId, targetTypeId, code, name, description: text(raw.description), imageUrl: text(raw.imageUrl), imageAssetId: text(raw.imageAssetId), width: Number.isFinite(width) && width > 0 ? width : undefined, height: Number.isFinite(height) && height > 0 ? height : undefined, dimensionUnit, properties: record(raw.properties) ? raw.properties : undefined }];
  });
  const shootingFormats = legacyArray(configuration.shootingFormats).map((raw) => legacyShootingFormat({ ...((record(raw) ? raw : {}) as object), rulesetId }, now)).filter((item): item is ShootingFormat => Boolean(item)).map((item) => ({ id: item.id, code: item.code, name: item.name, description: item.description, arrowsPerShootingUnit: item.arrowsPerShootingUnit, arrowsMode: item.arrowsMode, stopAfterScoringHit: item.stopAfterScoringHit, scoreAggregation: item.scoreAggregation, spotCounting: item.spotCounting, arrowScoringOverrides: item.arrowScoringOverrides, additionalRules: item.additionalRules }));
  const additionalRules = record(configuration.additionalRules) ? configuration.additionalRules : undefined;
  const categoriesRaw = Array.isArray(configuration.categories) ? configuration.categories : additionalRules && Array.isArray(additionalRules.categories) ? additionalRules.categories : [];
  const categories = categoriesRaw.flatMap((raw) => {
    if (!record(raw)) return [];
    const categoryId = text(raw.id); const code = text(raw.code); const name = text(raw.name);
    return categoryId && code && name ? [{ id: categoryId, code, name, description: text(raw.description), criteria: record(raw.criteria) ? raw.criteria : undefined, effectiveFrom: text(raw.effectiveFrom), effectiveTo: text(raw.effectiveTo) }] : [];
  });
  return { id, courseId, rulesetId, rulesetName: text(value.rulesetName) ?? "Règlement historique", rulesetVersion: text(value.rulesetVersion) ?? "1", federationId: text(value.federationId), regulationType: value.regulationType === "friendly" ? "friendly" : value.regulationType === "federation" ? "federation" : undefined, capturedAt: text(value.capturedAt) ?? now, activityDate: text(value.activityDate), scoringRuleValidity: value.scoringRuleValidity === "complete" && text(value.activityDate) ? "complete" : "unknown_legacy", createdAt: text(value.createdAt) ?? now, configuration: { categories, scoringRules, targetZones, targetTypes, targetConfigurations, shootingFormats, additionalRules } };
}

/** Captures the browser's legacy data, then imports it once without deleting source keys. */
export async function ensureCourseDataReady(): Promise<void> {
  if (typeof window === "undefined") throw new Error("La configuration des parcours est disponible dans le navigateur.");
  if (readinessPromise) return readinessPromise;
  readinessPromise = (async () => {
    await ensureActivityDataReady();
    await captureLegacyLocalStorageOnce();
    const keys: LegacyLocalStorageKey[] = [
      "archery-manager-activity-courses", "archery-manager-activity-targets",
      "archery-manager-rulesets", "archery-manager-ruleset-categories",
      "archery-manager-target-types", "archery-manager-target-configurations", "archery-manager-target-zones",
      "archery-manager-scoring-rules", "archery-manager-shooting-formats",
      "archery-manager-activity-ruleset-snapshots",
    ];
    const legacy = await Promise.all(keys.map((key) => readCapturedLegacyValue<unknown>(key, [])));
    const [rawCourses, rawTargets, rawRulesets, rawCategories, rawTypes, rawTargetConfigurations, rawZones, rawScoring, rawFormats, rawSnapshots] = legacy.map(legacyArray);
    const now = new Date().toISOString();
    await withAppTransaction(COURSE_STORES, "readwrite", async (tx) => {
      const metadata = tx.objectStore("metadata");
      if (await requestToPromise(metadata.get(COURSE_MIGRATION_KEY))) return;
      const readAll = <T>(storeName: AppStoreName) => requestToPromise(tx.objectStore(storeName).getAll()) as Promise<T[]>;
      const [oldCourses, oldTargets, rulesets, categories, targetTypes, targetConfigurations, targetZones, scoringRules, formats, snapshots] = await Promise.all([
        readAll<ActivityCourse>("activityCourses"), readAll<ActivityTarget>("activityTargets"),
        readAll<Ruleset>("rulesets"), readAll<RulesetCategory>("rulesetCategories"),
        readAll<TargetType>("targetTypes"), readAll<TargetConfiguration>("targetConfigurations"), readAll<TargetZone>("targetZones"),
        readAll<ScoringRule>("scoringRules"), readAll<ShootingFormat>("shootingFormats"),
        readAll<ActivityRulesetSnapshot>("activityRulesetSnapshots"),
      ]);
      const courseIds = new Set(oldCourses.map((item) => item.id));
      const importedCourses: ActivityCourse[] = [];
      for (const raw of rawCourses) {
        const item = asCourse(raw, now);
        if (!item || courseIds.has(item.id)) continue;
        courseIds.add(item.id);
        importedCourses.push(item);
      }
      const allCourses = [...oldCourses, ...importedCourses];
      const byId = new Map(allCourses.map((item) => [item.id, item]));
      const targetIds = new Set(oldTargets.map((item) => item.id));
      const importedTargets = rawTargets.flatMap((item) => {
        if (!record(item)) return [];
        const course = byId.get(String(item.courseId));
        if (!course) return [];
        const target = asTarget(item, course, now);
        if (!target || targetIds.has(target.id)) return [];
        targetIds.add(target.id);
        return [target];
      });
      const normRulesets = rawRulesets.filter(record) as unknown as Ruleset[];
      const normCategories = rawCategories.map((item) => legacyRulesetCategory(item, now)).filter((item): item is RulesetCategory => Boolean(item));
      const normTypes = rawTypes.map((item) => legacyTargetType(item, now)).filter((item): item is TargetType => Boolean(item));
      const normTargetConfigurations = rawTargetConfigurations.map((item) => legacyTargetConfiguration(item, now)).filter((item): item is TargetConfiguration => Boolean(item));
      const normZones = rawZones.map((item) => legacyTargetZone(item, now)).filter((item): item is TargetZone => Boolean(item));
      const normScoring = rawScoring.map((item) => legacyScoringRule(item, now)).filter((item): item is ScoringRule => Boolean(item));
      const normFormats = rawFormats.map((item) => legacyShootingFormat(item, now)).filter((item): item is ShootingFormat => Boolean(item));
      const normSnapshots = rawSnapshots.map((item) => legacyRulesetSnapshot(item, now)).filter((item): item is ActivityRulesetSnapshot => Boolean(item));
      const insertMissing = async <T extends { id: string }>(storeName: AppStoreName, existing: T[], additions: T[]) => {
        const have = new Set(existing.map((item) => item.id));
        for (const item of additions) {
          if (have.has(item.id)) continue;
          await requestToPromise(tx.objectStore(storeName).put(item));
          have.add(item.id);
        }
      };
      await insertMissing("activityCourses", oldCourses, importedCourses);
      await insertMissing("activityTargets", oldTargets, importedTargets);
      await insertMissing("rulesets", rulesets, normRulesets);
      await insertMissing("rulesetCategories", categories, normCategories);
      await insertMissing("targetTypes", targetTypes, normTypes);
      await insertMissing("targetConfigurations", targetConfigurations, normTargetConfigurations);
      await insertMissing("targetZones", targetZones, normZones);
      await insertMissing("scoringRules", scoringRules, normScoring);
      await insertMissing("shootingFormats", formats, normFormats);
      await insertMissing("activityRulesetSnapshots", snapshots, normSnapshots);
      const allCoursesNow = [...oldCourses, ...importedCourses];
      for (const item of allCoursesNow) {
        const hasSnapshot = item.configurationSnapshotId && (await requestToPromise(tx.objectStore("activityCourseSnapshots").get(item.configurationSnapshotId)));
        if (!hasSnapshot) await captureCourseSnapshot(tx, item.id);
      }
      await requestToPromise(metadata.put({ key: COURSE_MIGRATION_KEY, value: { importedAt: now }, updatedAt: now }));
    });

    // Importe aussi les configurations historiques lorsque la migration Lot 3
    // avait déjà été marquée comme terminée avant l'ajout de cette clé legacy.
    const capturedConfigurations = legacyArray(
      await readCapturedLegacyValue<unknown>("archery-manager-target-configurations", [])
    )
      .map((item) => legacyTargetConfiguration(item, new Date().toISOString()))
      .filter((item): item is TargetConfiguration => Boolean(item));
    await withAppTransaction(["targetConfigurations"], "readwrite", async (tx) => {
      const store = tx.objectStore("targetConfigurations");
      const existing = await requestToPromise(store.getAll()) as TargetConfiguration[];
      const ids = new Set(existing.map((item) => item.id));
      for (const item of capturedConfigurations) {
        if (ids.has(item.id)) continue;
        await requestToPromise(store.put(item));
        ids.add(item.id);
      }
    });

    await ensureTrainingReferenceDataSeeded();
  })().catch((error: unknown) => {
    readinessPromise = null;
    throw error;
  });
  return readinessPromise;
}

const SNAPSHOT_READ_STORES: AppStoreName[] = [
  "activityCourses", "activityTargets", "activityTargetComponents", "activityTargetPositions",
  "activityTargetComponentPositions", "activityTargetShootingConfigurations", "activityRulesetSnapshots",
  "targetTypes", "targetConfigurations", "shootingFormats", "activityCourseSnapshots",
];

async function all<T>(tx: IDBTransaction, name: AppStoreName): Promise<T[]> {
  return requestToPromise(tx.objectStore(name).getAll()) as Promise<T[]>;
}

async function captureCourseSnapshot(tx: IDBTransaction, courseId: string): Promise<ActivityCourseSnapshot> {
  const course = await requestToPromise(tx.objectStore("activityCourses").get(courseId)) as ActivityCourse | undefined;
  if (!course) throw new Error("Parcours introuvable.");
  const [targets, components, positions, componentPositions, shootingConfigurations, targetTypes, targetConfigurations, formats, rulesetSnapshots] = await Promise.all([
    all<ActivityTarget>(tx, "activityTargets"), all<ActivityTargetComponent>(tx, "activityTargetComponents"),
    all<ActivityTargetPosition>(tx, "activityTargetPositions"), all<ActivityTargetComponentPosition>(tx, "activityTargetComponentPositions"),
    all<ActivityTargetShootingConfiguration>(tx, "activityTargetShootingConfigurations"), all<TargetType>(tx, "targetTypes"),
    all<TargetConfiguration>(tx, "targetConfigurations"), all<ShootingFormat>(tx, "shootingFormats"),
    all<ActivityRulesetSnapshot>(tx, "activityRulesetSnapshots"),
  ]);
  const targetTypeById = new Map(targetTypes.map((item) => [item.id, item]));
  const targetConfigurationById = new Map(targetConfigurations.map((item) => [item.id, item]));
  const formatById = new Map(formats.map((item) => [item.id, item]));
  const courseTargets = targets.filter((item) => item.courseId === courseId).sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
  const snapshotTargets = courseTargets.map((target) => {
    const targetComponents = components.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
    const positionsForTarget = positions.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
    return {
      target,
      targetType: target.targetTypeId ? targetTypeById.get(target.targetTypeId) : undefined,
      targetConfiguration: target.targetConfigurationId ? targetConfigurationById.get(target.targetConfigurationId) : undefined,
      components: targetComponents.map((component) => ({
        component,
        targetType: targetTypeById.get(component.targetTypeId),
        targetConfiguration: component.targetConfigurationId ? targetConfigurationById.get(component.targetConfigurationId) : undefined,
      })),
      positions: positionsForTarget,
      componentPositions: componentPositions.filter((item) => targetComponents.some((component) => component.id === item.targetComponentId)).sort((a, b) => a.order - b.order),
      shootingConfigurations: shootingConfigurations.filter((item) => item.activityTargetId === target.id).map((configuration) => ({
        configuration,
        shootingFormat: formatById.get(configuration.shootingFormatId),
      })),
    };
  });
  const capturedAt = new Date().toISOString();
  const snapshotId = createCourseId();
  const updatedCourse = { ...course, configurationSnapshotId: snapshotId };
  const snapshot: ActivityCourseSnapshot = {
    id: snapshotId,
    activityId: course.activityId,
    courseId,
    capturedAt,
    createdAt: capturedAt,
    course: updatedCourse,
    rulesetSnapshot: course.rulesetSnapshotId ? rulesetSnapshots.find((item) => item.id === course.rulesetSnapshotId) : undefined,
    targets: snapshotTargets,
  };
  await requestToPromise(tx.objectStore("activityCourseSnapshots").add(snapshot));
  await requestToPromise(tx.objectStore("activityCourses").put(updatedCourse));
  return snapshot;
}

const COURSE_MUTATION_STORES = [...new Set<AppStoreName>([
  ...SNAPSHOT_READ_STORES, "activities", "activityTargetComponents", "activityTargetComponentPositions",
  "activityTargetShootingConfigurations", "shotRecords", "scoreSheets", "mediaAssets",
])];

async function withCourseMutation<T>(courseId: string, operation: (tx: IDBTransaction, course: ActivityCourse) => Promise<T>): Promise<T> {
  await ensureCourseDataReady();
  const legacySheets = readLegacyScoreSheets().filter((sheet) => sheet.courseId === courseId);
  if (legacySheets.some((sheet) => !sheet.courseSnapshotId)) throw new Error("Une feuille historique n'a pas d'instantané de parcours associé. Sa configuration est protégée contre les modifications rétroactives.");
  return withAppTransaction(COURSE_MUTATION_STORES, "readwrite", async (tx) => {
    const course = await requestToPromise(tx.objectStore("activityCourses").get(courseId)) as ActivityCourse | undefined;
    if (!course) throw new Error("Parcours introuvable.");
    const activity = await requestToPromise(tx.objectStore("activities").get(course.activityId)) as Activity | undefined;
    if (activity?.type === "collective_training" && (activity.status === "completed" || activity.status === "cancelled")) {
      throw new Error("Le parcours commun est verrouillé après la clôture de l'entraînement.");
    }
    const result = await operation(tx, course);
    const snapshot = await captureCourseSnapshot(tx, courseId);
    if (activity && ["individual_training", "collective_training", "open_training"].includes(activity.type)) {
      const sheets = await requestToPromise(tx.objectStore("scoreSheets").index("courseId").getAll(courseId)) as ScoreSheet[];
      const now = new Date().toISOString();
      // Seul un entraînement collectif partage l'évolution Open entre toutes
      // les feuilles, y compris celles déjà commencées. En individuel, une fiche
      // ayant déjà reçu un tir conserve son instantané historique.
      const sharedCourse = activity.type === "collective_training" || activity.type === "open_training";
      for (const sheet of sheets) {
        if (sheet.activityId !== activity.id || sheet.courseSnapshotId === snapshot.id) continue;
        if (sharedCourse) {
          // Les parcours collectifs et Open évoluent pour toutes les fiches du groupe.
          await requestToPromise(tx.objectStore("scoreSheets").put({ ...sheet, courseSnapshotId: snapshot.id, updatedAt: now }));
          continue;
        }
        // Sur un parcours individuel à nombre fixe, une fiche sans aucun tir peut
        // encore suivre la configuration finalisée du parcours. Dès qu'une flèche
        // existe, son instantané reste figé pour préserver l'historique du score.
        if (activity.type === "individual_training" && sheet.status === "in_progress"
          && sheet.rulesetSnapshotId === snapshot.rulesetSnapshot?.id) {
          const savedShots = await requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
          if (savedShots.length === 0) {
            await requestToPromise(tx.objectStore("scoreSheets").put({ ...sheet, courseSnapshotId: snapshot.id, updatedAt: now }));
          }
        }
      }
    }
    return result;
  });
}

export async function getActivityCourseData(activityId: string): Promise<ActivityCourseData> {
  await ensureCourseDataReady();
  const [courses, targets, components, positions, componentPositions, shootingConfigurations, allSnapshots, rulesetSnapshots] = await Promise.all([
    getRecordsByIndex("activityCourses", "activityId", activityId),
    getRecordsByIndex("activityTargets", "activityId", activityId),
    getAllRecords("activityTargetComponents"), getAllRecords("activityTargetPositions"),
    getAllRecords("activityTargetComponentPositions"), getAllRecords("activityTargetShootingConfigurations"),
    getRecordsByIndex("activityCourseSnapshots", "activityId", activityId),
    getAllRecords("activityRulesetSnapshots"),
  ]);
  const courseIds = new Set(courses.map((item) => item.id));
  const targetIds = new Set(targets.map((item) => item.id));
  const componentIds = new Set(components.filter((item) => targetIds.has(item.activityTargetId)).map((item) => item.id));
  return {
    courses: orderBy(courses, (item) => item.order),
    targets,
    components: components.filter((item) => targetIds.has(item.activityTargetId)),
    positions: positions.filter((item) => targetIds.has(item.activityTargetId)),
    componentPositions: componentPositions.filter((item) => componentIds.has(item.targetComponentId)),
    shootingConfigurations: shootingConfigurations.filter((item) => targetIds.has(item.activityTargetId)),
    snapshots: allSnapshots.filter((item) => courseIds.has(item.courseId)).sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)),
    rulesetSnapshots,
  };
}

export async function getActivityCourse(courseId: string): Promise<ActivityCourse | undefined> {
  await ensureCourseDataReady();
  return getRecordByKey("activityCourses", courseId);
}

export async function listActivityCourses(): Promise<ActivityCourse[]> {
  await ensureCourseDataReady();
  return getAllRecords("activityCourses");
}

export async function createActivityCourse(input: Pick<ActivityCourse, "activityId" | "name"> & Partial<Pick<ActivityCourse, "description" | "targetCount" | "targetMode">>): Promise<ActivityCourse> {
  await ensureCourseDataReady();
  const activity = await getActivity(input.activityId);
  if (!activity) throw new Error("L'activité liée à ce parcours n'existe pas.");
  if (!input.name.trim()) throw new Error("Le nom du parcours est obligatoire.");
  if (input.targetCount !== undefined && (!Number.isInteger(input.targetCount) || input.targetCount < 1)) throw new Error("Le nombre de cibles doit être un entier positif.");
  const courses = await getRecordsByIndex("activityCourses", "activityId", input.activityId);
  const now = new Date().toISOString();
  const targetMode = input.targetMode === "open" ? "open" : "fixed";
  const course: ActivityCourse = { id: createCourseId(), activityId: input.activityId, name: input.name.trim(), description: text(input.description), order: courses.length + 1, targetMode, targetCount: targetMode === "fixed" ? input.targetCount : undefined, createdAt: now, updatedAt: now };
  await withAppTransaction([...SNAPSHOT_READ_STORES, "activities", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const currentActivity = await requestToPromise(tx.objectStore("activities").get(input.activityId)) as Activity | undefined;
    if (!currentActivity) throw new Error("L'activité liée à ce parcours n'existe plus.");
    const currentCourses = await requestToPromise(tx.objectStore("activityCourses").index("activityId").getAll(input.activityId)) as ActivityCourse[];
    if (currentActivity.type === "collective_training" && currentCourses.length > 0) {
      throw new Error("Un entraînement collectif ne peut comporter qu'un seul parcours commun.");
    }
    await requestToPromise(tx.objectStore("activityCourses").add(course));
    await captureCourseSnapshot(tx, course.id);
  });
  return getActivityCourse(course.id) as Promise<ActivityCourse>;
}

export async function updateActivityCourse(courseId: string, changes: Pick<ActivityCourse, "name" | "description" | "targetCount"> & { targetMode?: ActivityCourse["targetMode"] }): Promise<ActivityCourse> {
  return withCourseMutation(courseId, async (tx, current) => {
    if (!changes.name.trim()) throw new Error("Le nom du parcours est obligatoire.");
    if (changes.targetCount !== undefined && (!Number.isInteger(changes.targetCount) || changes.targetCount < 1)) throw new Error("Le nombre de cibles doit être un entier positif.");
    const targetMode = changes.targetMode ?? current.targetMode ?? "fixed";
    const existingTargets = await requestToPromise(tx.objectStore("activityTargets").index("courseId").getAll(current.id)) as ActivityTarget[];
    if (targetMode === "fixed" && changes.targetCount !== undefined && existingTargets.length > changes.targetCount) throw new Error("Le nombre de cibles ne peut pas être inférieur au nombre de cibles déjà renseignées.");
    const updated = { ...current, name: changes.name.trim(), description: text(changes.description), targetMode, targetCount: targetMode === "fixed" ? changes.targetCount : undefined, validatedTargetCount: undefined, targetCountValidatedAt: undefined, targetsValidatedAt: undefined, updatedAt: new Date().toISOString() };
    await requestToPromise(tx.objectStore("activityCourses").put(updated));
    return updated;
  });
}


/** Confirms the common final target count for a collective Open training. */
export async function validateOpenTrainingTargetCount(courseId: string, targetCount: number): Promise<ActivityCourse> {
  if (!Number.isInteger(targetCount) || targetCount < 1) throw new Error("Le nombre final de cibles doit être un entier positif.");
  return withCourseMutation(courseId, async (tx, course) => {
    const activity = await requestToPromise(tx.objectStore("activities").get(course.activityId)) as Activity | undefined;
    if (activity?.type !== "collective_training" || course.targetMode !== "open") {
      throw new Error("La validation du nombre final concerne uniquement un parcours Open collectif.");
    }
    const targets = (await requestToPromise(tx.objectStore("activityTargets").index("courseId").getAll(courseId)) as ActivityTarget[])
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
    if (targetCount > targets.length) {
      throw new Error(`Le nombre final ne peut pas dépasser les ${targets.length} cibles ajoutées au parcours partagé.`);
    }
    const sheets = (await requestToPromise(tx.objectStore("scoreSheets").index("courseId").getAll(courseId)) as ScoreSheet[])
      .filter((sheet) => sheet.activityId === activity.id);
    for (const sheet of sheets) {
      // Un archer ayant quitté le peloton peut avoir un décompte individuel
      // différent du nombre commun confirmé pour les autres feuilles.
      const sheetTargetCount = sheet.validatedTargetCount ?? targetCount;
      if (!Number.isInteger(sheetTargetCount) || sheetTargetCount < 1 || sheetTargetCount > targets.length) {
        throw new Error("Le nombre individuel validé d'une feuille est incohérent avec le parcours partagé.");
      }
      const includedTargetIds = new Set(targets.slice(0, sheetTargetCount).map((target) => target.id));
      const shots = await requestToPromise(tx.objectStore("shotRecords").index("scoreSheetId").getAll(sheet.id)) as ShotRecord[];
      if (shots.some((shot) => shot.targetId && !includedTargetIds.has(shot.targetId))) {
        throw new Error("Une flèche a été enregistrée sur une cible située au-delà du nombre validé pour sa feuille. Corrigez la saisie avant de valider le parcours.");
      }
    }
    const now = new Date().toISOString();
    const updated = { ...course, validatedTargetCount: targetCount, targetCountValidatedAt: now, updatedAt: now };
    await requestToPromise(tx.objectStore("activityCourses").put(updated));
    return updated;
  });
}

export async function validateActivityCourseTargets(courseId: string): Promise<ActivityCourse> {
  return withCourseMutation(courseId, async (tx, course) => {
    if ((course.targetMode ?? "fixed") === "open") throw new Error("Un parcours Open ne se valide pas depuis la configuration des cibles.");
    if (!course.rulesetId || !course.rulesetSnapshotId || !course.shootingFormatId) throw new Error("Validez d'abord le règlement et le format de tir du parcours.");
    const frozenRules = await requestToPromise(tx.objectStore("activityRulesetSnapshots").get(course.rulesetSnapshotId)) as ActivityRulesetSnapshot | undefined;
    if (!frozenRules || frozenRules.rulesetId !== course.rulesetId) throw new Error("L'instantané du règlement associé au parcours est absent ou incohérent.");
    if (course.scoringCategoryId && !frozenRules.configuration.categories?.some((item) => item.id === course.scoringCategoryId)) throw new Error("La catégorie sélectionnée est absente de l'instantané du règlement.");
    if (!frozenRules.configuration.shootingFormats?.some((item) => item.id === course.shootingFormatId)) throw new Error("Le format de tir sélectionné est absent de l'instantané du règlement.");
    if (!Number.isInteger(course.targetCount) || !course.targetCount || course.targetCount < 1) throw new Error("Le nombre de cibles prévu doit être défini.");
    const targets = await requestToPromise(tx.objectStore("activityTargets").index("courseId").getAll(courseId)) as ActivityTarget[];
    if (targets.length !== course.targetCount) throw new Error(`Le parcours doit contenir exactement ${course.targetCount} cibles avant validation (actuellement ${targets.length}).`);
    const numbers = targets.map((target) => target.number.trim());
    if (targets.some((target) => !target.number.trim()) || new Set(numbers.map((value) => value.toLocaleLowerCase())).size !== numbers.length) {
      throw new Error("Chaque cible doit avoir un numéro distinct avant validation.");
    }
    const allComponents = await all<ActivityTargetComponent>(tx, "activityTargetComponents");
    for (const target of targets) {
      if (target.kind !== "composite") continue;
      const components = allComponents.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
      if (!components.length || components.some((item) => !item.name?.trim()) || components.some((item, index) => item.order !== index + 1)) {
        throw new Error(`La cible composée n° ${target.number} doit avoir des composants nommés et ordonnés sans interruption.`);
      }
    }
    const now = new Date().toISOString();
    const validated = { ...course, targetsValidatedAt: now, updatedAt: now };
    await requestToPromise(tx.objectStore("activityCourses").put(validated));
    return validated;
  });
}

export async function reorderActivityCourses(activityId: string, orderedCourseIds: string[]): Promise<void> {
  await ensureCourseDataReady();
  await withAppTransaction([...SNAPSHOT_READ_STORES, "activityCourseSnapshots"], "readwrite", async (tx) => {
    const courses = await requestToPromise(tx.objectStore("activityCourses").index("activityId").getAll(activityId)) as ActivityCourse[];
    if (orderedCourseIds.length !== courses.length || new Set(orderedCourseIds).size !== courses.length || orderedCourseIds.some((id) => !courses.some((course) => course.id === id))) throw new Error("L'ordre fourni ne correspond pas aux parcours de cette activité.");
    for (const [index, id] of orderedCourseIds.entries()) {
      const item = courses.find((course) => course.id === id)!;
      await requestToPromise(tx.objectStore("activityCourses").put({ ...item, order: index + 1, updatedAt: new Date().toISOString() }));
    }
    for (const id of orderedCourseIds) await captureCourseSnapshot(tx, id);
  });
}

export async function deleteActivityCourse(courseId: string): Promise<void> {
  await ensureCourseDataReady();
  if (readLegacyScoreSheets().some((sheet) => sheet.courseId === courseId)) throw new Error("Ce parcours est conservé par une feuille de marque historique.");
  await withAppTransaction(COURSE_MUTATION_STORES, "readwrite", async (tx) => {
    const course = await requestToPromise(tx.objectStore("activityCourses").get(courseId)) as ActivityCourse | undefined;
    if (!course) return;
    const activity = await requestToPromise(tx.objectStore("activities").get(course.activityId)) as Activity | undefined;
    if (activity?.type === "collective_training" && (activity.status === "completed" || activity.status === "cancelled")) {
      throw new Error("Le parcours commun est verrouillé après la clôture de l'entraînement.");
    }
    const sheets = await all<{ courseId: string }>(tx, "scoreSheets");
    if (sheets.some((sheet) => sheet.courseId === courseId)) throw new Error("Ce parcours est référencé par une feuille de marque et ne peut pas être supprimé.");
    const targets = (await all<ActivityTarget>(tx, "activityTargets")).filter((item) => item.courseId === courseId);
    const targetIds = new Set(targets.map((item) => item.id));
    const components = (await all<ActivityTargetComponent>(tx, "activityTargetComponents")).filter((item) => targetIds.has(item.activityTargetId));
    const componentIds = new Set(components.map((item) => item.id));
    const positions = (await all<ActivityTargetPosition>(tx, "activityTargetPositions")).filter((item) => targetIds.has(item.activityTargetId));
    const [shots, allCourses] = await Promise.all([all<{ targetId: string }>(tx, "shotRecords"), all<ActivityCourse>(tx, "activityCourses")]);
    if (shots.some((shot) => targetIds.has(shot.targetId))) throw new Error("Des tirs historiques utilisent les cibles de ce parcours.");
    for (const item of components) await requestToPromise(tx.objectStore("activityTargetComponents").delete(item.id));
    for (const item of positions) await requestToPromise(tx.objectStore("activityTargetPositions").delete(item.id));
    for (const item of (await all<ActivityTargetComponentPosition>(tx, "activityTargetComponentPositions")).filter((row) => componentIds.has(row.targetComponentId))) await requestToPromise(tx.objectStore("activityTargetComponentPositions").delete(item.id));
    for (const item of (await all<ActivityTargetShootingConfiguration>(tx, "activityTargetShootingConfigurations")).filter((row) => targetIds.has(row.activityTargetId))) await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").delete(item.id));
    for (const target of targets) await requestToPromise(tx.objectStore("activityTargets").delete(target.id));
    await requestToPromise(tx.objectStore("activityCourses").delete(courseId));
    const remaining = allCourses.filter((item) => item.activityId === course.activityId && item.id !== courseId).sort((a, b) => a.order - b.order);
    for (const [index, item] of remaining.entries()) await requestToPromise(tx.objectStore("activityCourses").put({ ...item, order: index + 1 }));
  });
}

export async function saveActivityTarget(target: ActivityTarget, insertAt?: number): Promise<ActivityTarget> {
  return withCourseMutation(target.courseId, async (tx, course) => {
    const existing = await requestToPromise(tx.objectStore("activityTargets").get(target.id)) as ActivityTarget | undefined;
    if (existing && (existing.courseId !== target.courseId || existing.activityId !== target.activityId)) throw new Error("Une cible existante ne peut pas être déplacée vers un autre parcours; créez une nouvelle cible afin de conserver les historiques.");
    if (target.activityId !== course.activityId) throw new Error("La cible et son parcours doivent appartenir à la même activité.");
    if (!target.number.trim()) throw new Error("Le numéro de cible est obligatoire.");
    const typeId = target.targetTypeId;
    if (target.kind === "simple" && !typeId) throw new Error("Une cible simple doit avoir un type.");
    if (typeId) {
      const type = await requestToPromise(tx.objectStore("targetTypes").get(typeId)) as TargetType | undefined;
      if (!type) throw new Error("Le type de cible sélectionné n'existe pas.");
      if (course.rulesetId && type.rulesetId && type.rulesetId !== course.rulesetId) throw new Error("Le type de cible n'appartient pas au règlement du parcours.");
    }
    if (target.targetConfigurationId) {
      const config = await requestToPromise(tx.objectStore("targetConfigurations").get(target.targetConfigurationId)) as TargetConfiguration | undefined;
      if (!config || (typeId && config.targetTypeId !== typeId)) throw new Error("La configuration choisie ne correspond pas au type de cible.");
    }
    if (target.imageAssetId && !(await requestToPromise(tx.objectStore("mediaAssets").get(target.imageAssetId)))) throw new Error("La photo de cette cible n'existe pas.");
    if (target.distanceYards !== undefined && (!Number.isFinite(target.distanceYards) || target.distanceYards <= 0)) throw new Error("La distance doit être un nombre positif de yards.");
    const targets = await requestToPromise(tx.objectStore("activityTargets").index("courseId").getAll(course.id)) as ActivityTarget[];
    if (!existing && insertAt !== undefined) {
      if (!Number.isInteger(insertAt) || insertAt < 1 || insertAt > targets.length + 1) throw new Error("Choisissez un rang compris entre 1 et le nombre de cibles plus un.");
      const ordered = targets.slice().sort((a, b) => Number(a.number) - Number(b.number));
      const stamp = Date.now();
      for (const [index, item] of ordered.entries()) await requestToPromise(tx.objectStore("activityTargets").put({ ...item, number: `__insert_${stamp}_${index}` }));
      ordered.splice(insertAt - 1, 0, target);
      for (const [index, item] of ordered.entries()) {
        if (item.id !== target.id) await requestToPromise(tx.objectStore("activityTargets").put({ ...item, number: String(index + 1), updatedAt: new Date().toISOString() }));
      }
    }
    if (insertAt === undefined && targets.some((item) => item.number.trim().toLocaleLowerCase() === target.number.trim().toLocaleLowerCase() && item.id !== target.id)) throw new Error("Ce numéro est déjà utilisé dans le parcours.");
    if (!existing && course.targetMode !== "open" && course.targetCount !== undefined && targets.length >= course.targetCount) throw new Error(`Le parcours contient déjà les ${course.targetCount} cibles prévues.`);
    const now = new Date().toISOString();
    await requestToPromise(tx.objectStore("activityTargets").put({ ...target, number: target.number.trim(), updatedAt: now }));
    if (course.targetsValidatedAt) await requestToPromise(tx.objectStore("activityCourses").put({ ...course, targetsValidatedAt: undefined, updatedAt: now }));
    if (course.targetMode === "open" && course.targetCountValidatedAt) {
      await requestToPromise(tx.objectStore("activityCourses").put({ ...course, validatedTargetCount: undefined, targetCountValidatedAt: undefined, updatedAt: now }));
    }
    return target;
  });
}

export async function saveActivityTargetWithComponents(
  target: Extract<ActivityTarget, { kind: "composite" }>,
  components: ActivityTargetComponent[],
  insertAt?: number,
): Promise<ActivityTarget> {
  if (components.length < 1 || components.length > 20) throw new Error("Une cible composée doit contenir entre 1 et 20 composants.");
  if (!target.number.trim()) throw new Error("Le numéro de la cible est obligatoire.");
  if (components.some((component) => !component.name?.trim())) throw new Error("Chaque composant de la cible doit avoir un nom.");
  const sortedOrders = components.map((component) => component.order).sort((a, b) => a - b);
  if (sortedOrders.some((order, index) => order !== index + 1)) throw new Error("Les composants doivent être ordonnés sans interruption à partir de 1.");
  return withCourseMutation(target.courseId, async (tx, course) => {
    if (target.activityId !== course.activityId || !target.number.trim()) throw new Error("La cible et son parcours doivent être cohérents.");
    const targetStore = tx.objectStore("activityTargets");
    const existingTarget = await requestToPromise(targetStore.get(target.id)) as ActivityTarget | undefined;
    if (existingTarget && (existingTarget.courseId !== target.courseId || existingTarget.activityId !== target.activityId)) throw new Error("Une cible existante ne peut pas être déplacée vers un autre parcours.");
    if (target.imageAssetId && !(await requestToPromise(tx.objectStore("mediaAssets").get(target.imageAssetId)))) throw new Error("La photo de cette cible n'existe pas.");
    if (target.distanceYards !== undefined && (!Number.isFinite(target.distanceYards) || target.distanceYards <= 0)) throw new Error("La distance doit être un nombre positif de yards.");
    const targets = await requestToPromise(targetStore.index("courseId").getAll(course.id)) as ActivityTarget[];
    if (!existingTarget && insertAt !== undefined) {
      if (!Number.isInteger(insertAt) || insertAt < 1 || insertAt > targets.length + 1) throw new Error("Choisissez un rang compris entre 1 et le nombre de cibles plus un.");
      const ordered = targets.slice().sort((a, b) => Number(a.number) - Number(b.number));
      const stamp = Date.now();
      for (const [index, item] of ordered.entries()) await requestToPromise(targetStore.put({ ...item, number: `__insert_${stamp}_${index}` }));
      ordered.splice(insertAt - 1, 0, target);
      for (const [index, item] of ordered.entries()) if (item.id !== target.id) await requestToPromise(targetStore.put({ ...item, number: String(index + 1), updatedAt: new Date().toISOString() }));
    } else if (targets.some((item) => item.number.trim().toLocaleLowerCase() === target.number.trim().toLocaleLowerCase() && item.id !== target.id)) throw new Error("Ce numéro est déjà utilisé dans le parcours.");
    if (!existingTarget && course.targetMode !== "open" && course.targetCount !== undefined && targets.length >= course.targetCount) throw new Error(`Le parcours contient déjà les ${course.targetCount} cibles prévues.`);
    const orders = new Set<number>();
    for (const component of components) {
      if (component.activityTargetId !== target.id || !Number.isInteger(component.order) || component.order < 1 || orders.has(component.order)) {
        throw new Error("Les composants doivent appartenir à la cible et avoir un ordre unique.");
      }
      orders.add(component.order);
      const type = await requestToPromise(tx.objectStore("targetTypes").get(component.targetTypeId)) as TargetType | undefined;
      if (!type || (course.rulesetId && type.rulesetId && type.rulesetId !== course.rulesetId)) {
        throw new Error("Le type de référence du composant n'est pas compatible avec le règlement du parcours.");
      }
    }
    const now = new Date().toISOString();
    const componentStore = tx.objectStore("activityTargetComponents");
    const previousComponents = (await all<ActivityTargetComponent>(tx, "activityTargetComponents")).filter((item) => item.activityTargetId === target.id);
    const retainedIds = new Set(components.map((item) => item.id));
    const removedComponents = previousComponents.filter((item) => !retainedIds.has(item.id));
    if (removedComponents.length) {
      const removedIds = new Set(removedComponents.map((item) => item.id));
      const shots = await all<{ targetComponentId?: string }>(tx, "shotRecords");
      if (shots.some((shot) => shot.targetComponentId && removedIds.has(shot.targetComponentId))) throw new Error("Un composant ayant déjà reçu une flèche ne peut pas être supprimé.");
      const sheets = await all<{ courseId: string; scoreEntries?: Array<{ targetId?: string; componentIndex?: number }> }>(tx, "scoreSheets");
      if (sheets.some((sheet) => sheet.courseId === target.courseId && sheet.scoreEntries?.some((entry) => entry.targetId === target.id && entry.componentIndex !== undefined && removedComponents.some((component) => component.order - 1 === entry.componentIndex)))) throw new Error("Un composant déjà utilisé sur une feuille de marque ne peut pas être supprimé.");
      const associations = await all<ActivityTargetComponentPosition>(tx, "activityTargetComponentPositions");
      for (const component of removedComponents) {
        await requestToPromise(componentStore.delete(component.id));
        for (const association of associations.filter((item) => item.targetComponentId === component.id)) await requestToPromise(tx.objectStore("activityTargetComponentPositions").delete(association.id));
      }
    }
    await requestToPromise(targetStore.put({ ...target, number: target.number.trim(), updatedAt: now }));
    for (const component of components) await requestToPromise(componentStore.put({ ...component, updatedAt: now }));
    if (course.targetsValidatedAt) await requestToPromise(tx.objectStore("activityCourses").put({ ...course, targetsValidatedAt: undefined, updatedAt: now }));
    if (course.targetMode === "open" && course.targetCountValidatedAt) {
      await requestToPromise(tx.objectStore("activityCourses").put({ ...course, validatedTargetCount: undefined, targetCountValidatedAt: undefined, updatedAt: now }));
    }
    return target;
  });
}

export async function deleteActivityTarget(targetId: string): Promise<void> {
  await ensureCourseDataReady();
  const target = await getRecordByKey("activityTargets", targetId);
  if (!target) return;
  if (readLegacyScoreSheets().some((sheet) => sheet.courseId === target.courseId && sheet.scoreEntries?.some((entry) => entry.targetId === targetId))) throw new Error("Cette cible est référencée par une feuille de marque historique.");
  await withCourseMutation(target.courseId, async (tx, course) => {
    const shots = await all<{ targetId: string }>(tx, "shotRecords");
    if (shots.some((shot) => shot.targetId === targetId)) throw new Error("Cette cible est référencée par des tirs et ne peut pas être supprimée.");
    const sheets = await all<{ courseId: string; scoreEntries?: Array<{ targetId?: string }> }>(tx, "scoreSheets");
    if (sheets.some((sheet) => sheet.courseId === target.courseId && sheet.scoreEntries?.some((entry) => entry.targetId === targetId))) throw new Error("Cette cible est référencée par une feuille de marque historique.");
    const components = (await all<ActivityTargetComponent>(tx, "activityTargetComponents")).filter((item) => item.activityTargetId === targetId);
    for (const item of components) {
      await requestToPromise(tx.objectStore("activityTargetComponents").delete(item.id));
      for (const association of (await all<ActivityTargetComponentPosition>(tx, "activityTargetComponentPositions")).filter((row) => row.targetComponentId === item.id)) await requestToPromise(tx.objectStore("activityTargetComponentPositions").delete(association.id));
    }
    for (const item of (await all<ActivityTargetPosition>(tx, "activityTargetPositions")).filter((row) => row.activityTargetId === targetId)) await requestToPromise(tx.objectStore("activityTargetPositions").delete(item.id));
    for (const item of (await all<ActivityTargetShootingConfiguration>(tx, "activityTargetShootingConfigurations")).filter((row) => row.activityTargetId === targetId)) await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").delete(item.id));
    await requestToPromise(tx.objectStore("activityTargets").delete(targetId));
    const remainingTargets = (await all<ActivityTarget>(tx, "activityTargets")).filter((item) => item.courseId === target.courseId).sort((a, b) => Number(a.number) - Number(b.number));
    const renumberStamp = Date.now();
    for (const [index, item] of remainingTargets.entries()) await requestToPromise(tx.objectStore("activityTargets").put({ ...item, number: `__delete_${renumberStamp}_${index}` }));
    for (const [index, item] of remainingTargets.entries()) await requestToPromise(tx.objectStore("activityTargets").put({ ...item, number: String(index + 1), updatedAt: new Date().toISOString() }));
    if (course.targetsValidatedAt) await requestToPromise(tx.objectStore("activityCourses").put({ ...course, targetsValidatedAt: undefined, updatedAt: new Date().toISOString() }));
    if (course.targetMode === "open" && course.targetCountValidatedAt) {
      await requestToPromise(tx.objectStore("activityCourses").put({ ...course, validatedTargetCount: undefined, targetCountValidatedAt: undefined, updatedAt: new Date().toISOString() }));
    }
  });
}

export async function reorderActivityTargets(courseId: string, orderedTargetIds: string[]): Promise<void> {
  await withCourseMutation(courseId, async (tx) => {
    const targets = (await all<ActivityTarget>(tx, "activityTargets")).filter((item) => item.courseId === courseId);
    if (orderedTargetIds.length !== targets.length || new Set(orderedTargetIds).size !== targets.length || orderedTargetIds.some((id) => !targets.some((item) => item.id === id))) throw new Error("L'ordre fourni ne correspond pas aux cibles du parcours.");
    const stamp = Date.now();
    for (const [index, id] of orderedTargetIds.entries()) {
      const target = targets.find((item) => item.id === id)!;
      await requestToPromise(tx.objectStore("activityTargets").put({ ...target, number: `__tmp_${stamp}_${index}`, updatedAt: new Date().toISOString() }));
    }
    for (const [index, id] of orderedTargetIds.entries()) {
      const target = targets.find((item) => item.id === id)!;
      await requestToPromise(tx.objectStore("activityTargets").put({ ...target, number: String(index + 1), updatedAt: new Date().toISOString() }));
    }
    const course = await requestToPromise(tx.objectStore("activityCourses").get(courseId)) as ActivityCourse | undefined;
    if (course?.targetsValidatedAt || (course?.targetMode === "open" && course.targetCountValidatedAt)) {
      await requestToPromise(tx.objectStore("activityCourses").put({
        ...course,
        targetsValidatedAt: undefined,
        ...(course.targetMode === "open" ? { validatedTargetCount: undefined, targetCountValidatedAt: undefined } : {}),
        updatedAt: new Date().toISOString(),
      }));
    }
  });
}

export async function saveTargetComponent(component: ActivityTargetComponent): Promise<void> {
  const target = await getRecordByKey("activityTargets", component.activityTargetId);
  if (!target) throw new Error("La cible du composant n'existe pas.");
  await withCourseMutation(target.courseId, async (tx, course) => {
    const existing = await requestToPromise(tx.objectStore("activityTargetComponents").get(component.id)) as ActivityTargetComponent | undefined;
    if (existing && existing.activityTargetId !== component.activityTargetId) throw new Error("Un composant existant ne peut pas être déplacé vers une autre cible.");
    const type = await requestToPromise(tx.objectStore("targetTypes").get(component.targetTypeId)) as TargetType | undefined;
    if (!type) throw new Error("Le type de cible du composant n'existe pas.");
    if (course.rulesetId && type.rulesetId && type.rulesetId !== course.rulesetId) throw new Error("Le type de composant n'appartient pas au règlement du parcours.");
    if (component.imageAssetId && !(await requestToPromise(tx.objectStore("mediaAssets").get(component.imageAssetId)))) throw new Error("La photo locale choisie n'existe pas.");
    if (component.targetConfigurationId) {
      const config = await requestToPromise(tx.objectStore("targetConfigurations").get(component.targetConfigurationId)) as TargetConfiguration | undefined;
      if (!config || config.targetTypeId !== component.targetTypeId) throw new Error("La configuration ne correspond pas au type du composant.");
    }
    const items = (await all<ActivityTargetComponent>(tx, "activityTargetComponents")).filter((item) => item.activityTargetId === component.activityTargetId && item.id !== component.id);
    if (items.some((item) => item.order === component.order)) throw new Error("Deux composants d'une même cible ne peuvent partager le même ordre.");
    await requestToPromise(tx.objectStore("activityTargetComponents").put({ ...component, updatedAt: new Date().toISOString() }));
  });
}

export async function deleteTargetComponent(componentId: string): Promise<void> {
  await ensureCourseDataReady();
  const component = await getRecordByKey("activityTargetComponents", componentId);
  if (!component) return;
  const target = await getRecordByKey("activityTargets", component.activityTargetId);
  if (!target) throw new Error("Cible introuvable.");
  if (readLegacyScoreSheets().some((sheet) => sheet.courseId === target.courseId && sheet.scoreEntries?.some((entry) => entry.targetId === target.id && entry.componentIndex === component.order - 1))) throw new Error("Ce composant est référencé par une feuille de marque historique.");
  await withCourseMutation(target.courseId, async (tx) => {
    const shots = await all<{ targetComponentId?: string }>(tx, "shotRecords");
    if (shots.some((shot) => shot.targetComponentId === componentId)) throw new Error("Ce composant est référencé par un tir historique.");
    const sheets = await all<{ courseId: string; scoreEntries?: Array<{ targetId?: string; componentIndex?: number }> }>(tx, "scoreSheets");
    if (sheets.some((sheet) => sheet.courseId === target.courseId && sheet.scoreEntries?.some((entry) => entry.targetId === target.id && entry.componentIndex === component.order - 1))) throw new Error("Ce composant est référencé par une feuille de marque historique.");
    for (const association of (await all<ActivityTargetComponentPosition>(tx, "activityTargetComponentPositions")).filter((item) => item.targetComponentId === componentId)) await requestToPromise(tx.objectStore("activityTargetComponentPositions").delete(association.id));
    await requestToPromise(tx.objectStore("activityTargetComponents").delete(componentId));
    const remaining = (await all<ActivityTargetComponent>(tx, "activityTargetComponents")).filter((item) => item.activityTargetId === component.activityTargetId).sort((a, b) => a.order - b.order);
    for (const [index, item] of remaining.entries()) await requestToPromise(tx.objectStore("activityTargetComponents").put({ ...item, order: index + 1 }));
  });
}

export async function reorderTargetComponents(targetId: string, ids: string[]): Promise<void> {
  await ensureCourseDataReady();
  const target = await getRecordByKey("activityTargets", targetId);
  if (!target) throw new Error("Cible introuvable.");
  await withCourseMutation(target.courseId, async (tx) => {
    const items = (await all<ActivityTargetComponent>(tx, "activityTargetComponents")).filter((item) => item.activityTargetId === targetId);
    if (ids.length !== items.length || new Set(ids).size !== items.length || ids.some((id) => !items.some((item) => item.id === id))) throw new Error("L'ordre fourni ne correspond pas aux composants.");
    for (const [index, id] of ids.entries()) {
      const item = items.find((row) => row.id === id)!;
      await requestToPromise(tx.objectStore("activityTargetComponents").put({ ...item, order: -index - 1 }));
    }
    for (const [index, id] of ids.entries()) {
      const item = items.find((row) => row.id === id)!;
      await requestToPromise(tx.objectStore("activityTargetComponents").put({ ...item, order: index + 1, updatedAt: new Date().toISOString() }));
    }
  });
}

export async function saveTargetPosition(position: ActivityTargetPosition): Promise<void> {
  const target = await getRecordByKey("activityTargets", position.activityTargetId);
  if (!target) throw new Error("La cible de cette position n'existe pas.");
  await withCourseMutation(target.courseId, async (tx) => {
    const existing = await requestToPromise(tx.objectStore("activityTargetPositions").get(position.id)) as ActivityTargetPosition | undefined;
    if (existing && existing.activityTargetId !== position.activityTargetId) throw new Error("Une position existante ne peut pas être déplacée vers une autre cible.");
    const positions = (await all<ActivityTargetPosition>(tx, "activityTargetPositions")).filter((item) => item.activityTargetId === position.activityTargetId && item.id !== position.id);
    if (positions.some((item) => item.order === position.order || item.code.toLowerCase() === position.code.trim().toLowerCase())) throw new Error("L'ordre et le code d'une position doivent être uniques pour cette cible.");
    if (!position.code.trim() || !Number.isInteger(position.order) || position.order < 1) throw new Error("La position doit avoir un code et un ordre positif.");
    await requestToPromise(tx.objectStore("activityTargetPositions").put({ ...position, code: position.code.trim(), updatedAt: new Date().toISOString() }));
  });
}

export async function deleteTargetPosition(positionId: string): Promise<void> {
  await ensureCourseDataReady();
  const position = await getRecordByKey("activityTargetPositions", positionId);
  if (!position) return;
  const target = await getRecordByKey("activityTargets", position.activityTargetId);
  if (!target) throw new Error("Cible introuvable.");
  await withCourseMutation(target.courseId, async (tx) => {
    const shots = await all<{ targetPositionId?: string }>(tx, "shotRecords");
    if (shots.some((shot) => shot.targetPositionId === positionId)) throw new Error("Cette position est référencée par un tir historique.");
    for (const association of (await all<ActivityTargetComponentPosition>(tx, "activityTargetComponentPositions")).filter((item) => item.targetPositionId === positionId)) await requestToPromise(tx.objectStore("activityTargetComponentPositions").delete(association.id));
    await requestToPromise(tx.objectStore("activityTargetPositions").delete(positionId));
    const remaining = (await all<ActivityTargetPosition>(tx, "activityTargetPositions")).filter((item) => item.activityTargetId === position.activityTargetId).sort((a, b) => a.order - b.order);
    for (const [index, item] of remaining.entries()) await requestToPromise(tx.objectStore("activityTargetPositions").put({ ...item, order: index + 1 }));
  });
}

export async function reorderTargetPositions(targetId: string, ids: string[]): Promise<void> {
  await ensureCourseDataReady();
  const target = await getRecordByKey("activityTargets", targetId);
  if (!target) throw new Error("Cible introuvable.");
  await withCourseMutation(target.courseId, async (tx) => {
    const items = (await all<ActivityTargetPosition>(tx, "activityTargetPositions")).filter((item) => item.activityTargetId === targetId);
    if (ids.length !== items.length || new Set(ids).size !== items.length || ids.some((id) => !items.some((item) => item.id === id))) throw new Error("L'ordre fourni ne correspond pas aux positions.");
    for (const [index, id] of ids.entries()) {
      const item = items.find((row) => row.id === id)!;
      await requestToPromise(tx.objectStore("activityTargetPositions").put({ ...item, order: -index - 1 }));
    }
    for (const [index, id] of ids.entries()) {
      const item = items.find((row) => row.id === id)!;
      await requestToPromise(tx.objectStore("activityTargetPositions").put({ ...item, order: index + 1, updatedAt: new Date().toISOString() }));
    }
  });
}

export async function saveComponentPosition(association: ActivityTargetComponentPosition): Promise<void> {
  const component = await getRecordByKey("activityTargetComponents", association.targetComponentId);
  const position = await getRecordByKey("activityTargetPositions", association.targetPositionId);
  if (!component || !position || component.activityTargetId !== position.activityTargetId) throw new Error("Le composant et la position doivent appartenir à la même cible.");
  const target = await getRecordByKey("activityTargets", component.activityTargetId);
  if (!target) throw new Error("Cible introuvable.");
  await withCourseMutation(target.courseId, async (tx) => {
    const currentComponent = await requestToPromise(tx.objectStore("activityTargetComponents").get(association.targetComponentId)) as ActivityTargetComponent | undefined;
    const currentPosition = await requestToPromise(tx.objectStore("activityTargetPositions").get(association.targetPositionId)) as ActivityTargetPosition | undefined;
    if (!currentComponent || !currentPosition || currentComponent.activityTargetId !== currentPosition.activityTargetId || currentComponent.activityTargetId !== target.id) throw new Error("Le composant et la position doivent appartenir à la cible courante.");
    const rows = await all<ActivityTargetComponentPosition>(tx, "activityTargetComponentPositions");
    const existing = rows.find((item) => item.id === association.id);
    if (existing && existing.targetComponentId !== association.targetComponentId) throw new Error("Une association existante ne peut pas être déplacée vers un autre composant.");
    if (rows.some((item) => item.id !== association.id && item.targetComponentId === association.targetComponentId && item.targetPositionId === association.targetPositionId)) throw new Error("Cette association existe déjà.");
    if (rows.some((item) => item.id !== association.id && item.targetComponentId === association.targetComponentId && item.order === association.order)) throw new Error("L'ordre d'association doit être unique pour ce composant.");
    if (!Number.isInteger(association.order) || association.order < 1) throw new Error("L'ordre de l'association doit être positif.");
    await requestToPromise(tx.objectStore("activityTargetComponentPositions").put({ ...association, updatedAt: new Date().toISOString() }));
  });
}

export async function deleteComponentPosition(associationId: string): Promise<void> {
  await ensureCourseDataReady();
  const association = await getRecordByKey("activityTargetComponentPositions", associationId);
  if (!association) return;
  const component = await getRecordByKey("activityTargetComponents", association.targetComponentId);
  const target = component ? await getRecordByKey("activityTargets", component.activityTargetId) : undefined;
  if (!target) throw new Error("Cible introuvable pour cette association.");
  await withCourseMutation(target.courseId, async (tx) => {
    await requestToPromise(tx.objectStore("activityTargetComponentPositions").delete(associationId));
  });
}

export async function saveTargetShootingConfiguration(configuration: ActivityTargetShootingConfiguration): Promise<void> {
  const target = await getRecordByKey("activityTargets", configuration.activityTargetId);
  if (!target) throw new Error("Cible introuvable.");
  await withCourseMutation(target.courseId, async (tx, course) => {
    const existing = await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").get(configuration.id)) as ActivityTargetShootingConfiguration | undefined;
    if (existing && existing.activityTargetId !== configuration.activityTargetId) throw new Error("Une configuration de tir existante ne peut pas être déplacée vers une autre cible.");
    const format = await requestToPromise(tx.objectStore("shootingFormats").get(configuration.shootingFormatId)) as ShootingFormat | undefined;
    if (!format || !format.isActive) throw new Error("Le format de tir choisi n'existe pas ou n'est plus actif.");
    if (course.rulesetId && format.rulesetId !== course.rulesetId) throw new Error("Le format de tir doit appartenir au règlement associé au parcours.");
    const activity = await requestToPromise(tx.objectStore("activities").get(course.activityId)) as Activity | undefined;
    if (activity?.type === "collective_training") {
      if (!course.shootingFormatId) throw new Error("Associez d'abord le format de tir unique au parcours collectif.");
      if (configuration.shootingFormatId !== course.shootingFormatId) {
        throw new Error("Toutes les cibles d'un entraînement collectif doivent utiliser le format de tir unique du parcours.");
      }
      if (configuration.stopAfterScoringHit !== undefined || configuration.scoreAggregation !== undefined) {
        throw new Error("Un entraînement collectif ne peut pas modifier les règles d'arrêt ou d'agrégation du format commun.");
      }
    }
    if (configuration.arrowsAllowed !== undefined && (!Number.isInteger(configuration.arrowsAllowed) || configuration.arrowsAllowed < 1)) throw new Error("Le nombre de flèches doit être un entier positif.");
    const rows = (await all<ActivityTargetShootingConfiguration>(tx, "activityTargetShootingConfigurations")).filter((item) => item.activityTargetId === configuration.activityTargetId && item.id !== configuration.id);
    if (rows.some((item) => item.shootingFormatId === configuration.shootingFormatId)) throw new Error("Ce format est déjà configuré pour cette cible.");
    await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").put({ ...configuration, updatedAt: new Date().toISOString() }));
  });
}

export async function deleteTargetShootingConfiguration(configurationId: string): Promise<void> {
  await ensureCourseDataReady();
  const configuration = await getRecordByKey("activityTargetShootingConfigurations", configurationId);
  if (!configuration) return;
  const target = await getRecordByKey("activityTargets", configuration.activityTargetId);
  if (!target) throw new Error("Cible introuvable.");
  await withCourseMutation(target.courseId, async (tx) => {
    await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").delete(configurationId));
  });
}

export async function associateRulesetWithCourse(courseId: string, rulesetId: string, scoringCategoryId?: string, shootingFormatId?: string, regulationType?: "federation" | "friendly"): Promise<ActivityRulesetSnapshot> {
  await ensureCourseDataReady();
  if (readLegacyScoreSheets().some((sheet) => sheet.courseId === courseId && !sheet.courseSnapshotId)) throw new Error("Une feuille historique n'a pas d'instantané de parcours associé ; son règlement ne peut pas être remplacé.");
  return withAppTransaction([...new Set<AppStoreName>([...COURSE_MUTATION_STORES, "activities", "rulesets", "rulesetCategories", "scoringRules", "targetZones", "targetTypes", "targetConfigurations", "shootingFormats"])], "readwrite", async (tx) => {
    const course = await requestToPromise(tx.objectStore("activityCourses").get(courseId)) as ActivityCourse | undefined;
    const ruleset = await requestToPromise(tx.objectStore("rulesets").get(rulesetId)) as Ruleset | undefined;
    if (!course || !ruleset || ruleset.status !== "active") throw new Error("Choisissez un règlement actif et un parcours existant.");
    const activity = await requestToPromise(tx.objectStore("activities").get(course.activityId)) as Activity | undefined;
    if (!activity) throw new Error("L'activité associée à ce parcours est introuvable.");
    if (activity.type === "collective_training" && (activity.status === "completed" || activity.status === "cancelled")) {
      throw new Error("Le parcours commun est verrouillé après la clôture de l'entraînement.");
    }
    const activityDate = getLocalCalendarDate(activity.startsAt);
    if (!activityDate) throw new Error("La date de l'activité est invalide.");
    if (!isDateWithinValidityPeriod(activityDate, ruleset.effectiveFrom, ruleset.effectiveTo)) {
      throw new Error("Ce règlement n'est pas valide à la date prévue de l'activité.");
    }
    const [categories, scoringRules, targetZones, targetTypes, targetConfigurations, formats] = await Promise.all([
      all<RulesetCategory>(tx, "rulesetCategories"), all<ScoringRule>(tx, "scoringRules"),
      all<TargetZone>(tx, "targetZones"), all<TargetType>(tx, "targetTypes"),
      all<TargetConfiguration>(tx, "targetConfigurations"), all<ShootingFormat>(tx, "shootingFormats"),
    ]);
    const activeCategories = categories.filter((item) =>
      item.rulesetId === rulesetId &&
      item.isActive &&
      isDateWithinValidityPeriod(activityDate, item.effectiveFrom, item.effectiveTo)
    );
    if (scoringCategoryId && !activeCategories.some((item) => item.id === scoringCategoryId)) throw new Error("La catégorie choisie n'est pas active à la date de cette activité.");
    const activeCategoryIds = new Set(activeCategories.map((item) => item.id));
    const applicableRules = scoringRules.filter((item) =>
      item.rulesetId === rulesetId &&
      activeCategoryIds.has(item.categoryId) &&
      isDateWithinValidityPeriod(activityDate, item.effectiveFrom, item.effectiveTo)
    );
    if (!activeCategories.length || !applicableRules.length) throw new Error("Le règlement doit avoir une catégorie active et un barème valide à la date de cette activité.");
    const uniqueRuleKeys = new Set<string>();
    for (const rule of applicableRules) {
      const key = [rule.categoryId, rule.targetTypeId, rule.targetZoneId].join("|");
      if (uniqueRuleKeys.has(key)) throw new Error("Plusieurs barèmes sont valides simultanément pour une même catégorie, un même type de cible et une même zone.");
      uniqueRuleKeys.add(key);
    }
    for (const rule of applicableRules) {
      if (!activeCategories.some((item) => item.id === rule.categoryId) || !targetZones.some((item) => item.id === rule.targetZoneId && item.targetTypeId === rule.targetTypeId)) throw new Error("Le barème contient une catégorie ou une zone incohérente.");
    }
    const selectedFormat = shootingFormatId ? formats.find((item) => item.id === shootingFormatId && item.rulesetId === rulesetId && item.isActive) : undefined;
    if (shootingFormatId && !selectedFormat) throw new Error("Le format choisi doit être actif et rattaché à ce règlement.");
    if (activity.type === "collective_training" && !selectedFormat) {
      throw new Error("Un entraînement collectif doit utiliser un format de tir unique associé à son parcours.");
    }
    const usedTypeIds = new Set(applicableRules.map((item) => item.targetTypeId));
    const now = new Date().toISOString();
    const snapshot: ActivityRulesetSnapshot = {
      id: createCourseId(), courseId, rulesetId, rulesetName: ruleset.name,
      rulesetVersion: ruleset.version, federationId: ruleset.federationId, regulationType: regulationType ?? (ruleset.federationId ? "federation" : "friendly"), capturedAt: now, activityDate, scoringRuleValidity: "complete", createdAt: now,
      configuration: {
        categories: activeCategories.map(({ id, code, name, description, criteria, effectiveFrom, effectiveTo }) => ({ id, code, name, description, criteria, effectiveFrom, effectiveTo })),
        scoringRules: applicableRules.map((item) => ({ id: item.id, categoryId: item.categoryId, targetTypeId: item.targetTypeId, targetZoneId: item.targetZoneId, result: "hit", points: item.points, effectiveFrom: item.effectiveFrom, effectiveTo: item.effectiveTo })),
        targetZones: targetZones.filter((item) => usedTypeIds.has(item.targetTypeId)).map(({ id, targetTypeId, code, name, description, order, isSpot }) => ({ id, targetTypeId, code, name, description, order, isSpot })),
        targetTypes: targetTypes.filter((item) => usedTypeIds.has(item.id)).map(({ id, code, name, description, category }) => ({ id, code, name, description, category })),
        targetConfigurations: targetConfigurations.filter((item) => usedTypeIds.has(item.targetTypeId)).map(({ id, targetTypeId, code, name, description, imageUrl, imageAssetId, width, height, dimensionUnit, properties }) => ({ id, targetTypeId, code, name, description, imageUrl, imageAssetId, width, height, dimensionUnit, properties })),
        shootingFormats: formats.filter((item) => item.rulesetId === rulesetId && item.isActive && (!shootingFormatId || item.id === shootingFormatId)).map((item) => ({ ...item })),
        additionalRules: { rulesetType: ruleset.type, description: ruleset.description, sourceUrl: ruleset.sourceUrl, sourceLanguage: ruleset.sourceLanguage, effectiveFrom: ruleset.effectiveFrom, effectiveTo: ruleset.effectiveTo },
      },
    };
    await requestToPromise(tx.objectStore("activityRulesetSnapshots").add(snapshot));
    if (activity.type === "collective_training" && selectedFormat) {
      const courseTargetIds = new Set((await all<ActivityTarget>(tx, "activityTargets")).filter((item) => item.courseId === courseId).map((item) => item.id));
      const targetConfigurationsForCourse = (await all<ActivityTargetShootingConfiguration>(tx, "activityTargetShootingConfigurations"))
        .filter((item) => courseTargetIds.has(item.activityTargetId));
      for (const configuration of targetConfigurationsForCourse) {
        if (
          configuration.shootingFormatId !== selectedFormat.id ||
          configuration.stopAfterScoringHit !== undefined ||
          configuration.scoreAggregation !== undefined
        ) {
          await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").put({
            ...configuration,
            shootingFormatId: selectedFormat.id,
            stopAfterScoringHit: undefined,
            scoreAggregation: undefined,
            updatedAt: now,
          }));
        }
      }
    }
    const updated = { ...course, rulesetId, rulesetVersion: ruleset.version, regulationType: regulationType ?? (ruleset.federationId ? "federation" : "friendly"), rulesetSnapshotId: snapshot.id, scoringCategoryId, shootingFormatId: selectedFormat?.id, targetsValidatedAt: undefined, updatedAt: now };
    await requestToPromise(tx.objectStore("activityCourses").put(updated));
    await captureCourseSnapshot(tx, courseId);
    return snapshot;
  });
}

export async function duplicateCourse(courseId: string, name?: string): Promise<ActivityCourse> {
  await ensureCourseDataReady();
  const data = await getRecordByKey("activityCourses", courseId);
  if (!data) throw new Error("Parcours introuvable.");
  const full = await getActivityCourseData(data.activityId);
  const now = new Date().toISOString();
  const copyId = createCourseId();
  const sourceRulesetSnapshot = data.rulesetSnapshotId ? await getRecordByKey("activityRulesetSnapshots", data.rulesetSnapshotId) : undefined;
  if (data.rulesetSnapshotId && !sourceRulesetSnapshot) throw new Error("L'instantané du règlement source est absent; le parcours ne peut pas être dupliqué sans perdre sa cohérence historique.");
  const clonedRulesetSnapshot = sourceRulesetSnapshot ? { ...sourceRulesetSnapshot, id: createCourseId(), courseId: copyId, capturedAt: now, createdAt: now } : undefined;
  const copy: ActivityCourse = { ...data, id: copyId, name: name?.trim() || `${data.name} (copie)`, order: full.courses.length + 1, rulesetSnapshotId: clonedRulesetSnapshot?.id, configurationSnapshotId: undefined, createdAt: now, updatedAt: now };
  const targets = full.targets.filter((item) => item.courseId === courseId);
  await withAppTransaction([...COURSE_MUTATION_STORES, "activities"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get(data.activityId)) as Activity | undefined;
    const existingCourses = await requestToPromise(tx.objectStore("activityCourses").index("activityId").getAll(data.activityId)) as ActivityCourse[];
    if (activity?.type === "collective_training" && existingCourses.length > 0) {
      throw new Error("Un entraînement collectif ne peut comporter qu'un seul parcours commun.");
    }
    if (clonedRulesetSnapshot) await requestToPromise(tx.objectStore("activityRulesetSnapshots").add(clonedRulesetSnapshot));
    await requestToPromise(tx.objectStore("activityCourses").add(copy));
    const ids = new Map<string, string>();
    for (const target of targets) {
      const targetCopy = { ...target, id: createCourseId(), courseId: copy.id, activityId: copy.activityId, createdAt: now, updatedAt: undefined };
      ids.set(target.id, targetCopy.id);
      await requestToPromise(tx.objectStore("activityTargets").add(targetCopy));
      const targetComponents = full.components.filter((item) => item.activityTargetId === target.id);
      for (const component of targetComponents) {
        const componentCopy = { ...component, id: createCourseId(), activityTargetId: targetCopy.id, createdAt: now, updatedAt: undefined };
        ids.set(component.id, componentCopy.id);
        await requestToPromise(tx.objectStore("activityTargetComponents").add(componentCopy));
      }
      for (const position of full.positions.filter((item) => item.activityTargetId === target.id)) {
        const positionCopy = { ...position, id: createCourseId(), activityTargetId: targetCopy.id, createdAt: now, updatedAt: undefined };
        ids.set(position.id, positionCopy.id);
        await requestToPromise(tx.objectStore("activityTargetPositions").add(positionCopy));
      }
      for (const config of full.shootingConfigurations.filter((item) => item.activityTargetId === target.id)) await requestToPromise(tx.objectStore("activityTargetShootingConfigurations").add({ ...config, id: createCourseId(), activityTargetId: targetCopy.id, createdAt: now, updatedAt: undefined }));
    }
    for (const association of full.componentPositions) {
      const componentId = ids.get(association.targetComponentId);
      const positionId = ids.get(association.targetPositionId);
      if (componentId && positionId) await requestToPromise(tx.objectStore("activityTargetComponentPositions").add({ ...association, id: createCourseId(), targetComponentId: componentId, targetPositionId: positionId, createdAt: now, updatedAt: undefined }));
    }
    await captureCourseSnapshot(tx, copy.id);
  });
  return (await getActivityCourse(copy.id))!;
}
