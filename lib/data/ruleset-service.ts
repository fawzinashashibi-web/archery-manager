import type {
  ActivityCourse,
  ActivityCourseSnapshot,
  ActivityRulesetSnapshot,
  ActivityTarget,
  ActivityTargetComponent,
  Ruleset,
  RulesetCategory,
  RulesetEquipmentRule,
  ScoringRule,
  ShootingFormat,
  TargetConfiguration,
  TargetType,
  TargetZone,
} from "@/lib/models";
import { ensureCourseDataReady } from "@/lib/data/course-service";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import { getAllRecords } from "@/lib/data/repository";

export type RulesetData = {
  rulesets: Ruleset[];
  categories: RulesetCategory[];
  equipmentRules: RulesetEquipmentRule[];
  scoringRules: ScoringRule[];
  shootingFormats: ShootingFormat[];
  targetTypes: TargetType[];
  targetConfigurations: TargetConfiguration[];
  targetZones: TargetZone[];
};

const now = () => new Date().toISOString();
const clean = (value: string) => value.trim();

function validateValidityRange(effectiveFrom?: string, effectiveTo?: string): void {
  for (const [label, value] of [["début", effectiveFrom], ["fin", effectiveTo]] as const) {
    if (!value) continue;
    const date = value.slice(0, 10);
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00.000Z`) : undefined;
    if (!parsed || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      throw new Error(`La date de validité de ${label} est invalide.`);
    }
  }
  if (effectiveFrom && effectiveTo && effectiveTo.slice(0, 10) < effectiveFrom.slice(0, 10)) {
    throw new Error("La fin de validité ne peut pas précéder son début.");
  }
}

export async function getRulesetData(): Promise<RulesetData> {
  await ensureCourseDataReady();
  const [rulesets, categories, equipmentRules, scoringRules, shootingFormats, targetTypes, targetConfigurations, targetZones] = await Promise.all([
    getAllRecords("rulesets"), getAllRecords("rulesetCategories"), getAllRecords("rulesetEquipmentRules"),
    getAllRecords("scoringRules"), getAllRecords("shootingFormats"), getAllRecords("targetTypes"),
    getAllRecords("targetConfigurations"), getAllRecords("targetZones"),
  ]);
  return { rulesets, categories, equipmentRules, scoringRules, shootingFormats, targetTypes, targetConfigurations, targetZones };
}

export async function saveRuleset(item: Ruleset): Promise<void> {
  await ensureCourseDataReady();
  if (!clean(item.name) || !clean(item.version)) throw new Error("Le règlement doit avoir un nom et une version.");
  validateValidityRange(item.effectiveFrom, item.effectiveTo);
  await withAppTransaction(["rulesets"], "readwrite", async (tx) => {
    const all = await requestToPromise(tx.objectStore("rulesets").getAll()) as Ruleset[];
    if (all.some((other) => other.id !== item.id && other.name.trim().toLocaleLowerCase() === clean(item.name).toLocaleLowerCase() && other.version === item.version)) throw new Error("Ce nom et cette version de règlement existent déjà.");
    await requestToPromise(tx.objectStore("rulesets").put({ ...item, name: clean(item.name), version: clean(item.version), updatedAt: now() }));
  });
}

export async function deleteRuleset(id: string): Promise<void> {
  await ensureCourseDataReady();
  await withAppTransaction(["rulesets", "rulesetCategories", "rulesetEquipmentRules", "scoringRules", "shootingFormats", "activityRulesetSnapshots", "activityCourses", "activityCourseSnapshots", "activityTargetShootingConfigurations"], "readwrite", async (tx) => {
    const [snapshots, courses, courseSnapshots, formats, targetConfigs] = await Promise.all([
      requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as Promise<ActivityRulesetSnapshot[]>,
      requestToPromise(tx.objectStore("activityCourses").getAll()) as Promise<ActivityCourse[]>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
      requestToPromise(tx.objectStore("shootingFormats").index("rulesetId").getAll(id)) as Promise<ShootingFormat[]>,
      requestToPromise(tx.objectStore("activityTargetShootingConfigurations").getAll()) as Promise<Array<{ shootingFormatId: string }>>,
    ]);
    const formatIds = new Set(formats.map((item) => item.id));
    if (snapshots.some((item) => item.rulesetId === id) || courses.some((item) => item.rulesetId === id) || courseSnapshots.some((item) => item.rulesetSnapshot?.rulesetId === id) || targetConfigs.some((item) => formatIds.has(item.shootingFormatId))) throw new Error("Ce règlement est conservé par un parcours, une cible ou un instantané historique.");
    for (const [store, items] of [["rulesetCategories", await requestToPromise(tx.objectStore("rulesetCategories").getAll())], ["rulesetEquipmentRules", await requestToPromise(tx.objectStore("rulesetEquipmentRules").getAll())], ["scoringRules", await requestToPromise(tx.objectStore("scoringRules").getAll())], ["shootingFormats", await requestToPromise(tx.objectStore("shootingFormats").getAll())]] as const) {
      for (const item of items as Array<{ id: string; rulesetId?: string }>) if (item.rulesetId === id) await requestToPromise(tx.objectStore(store).delete(item.id));
    }
    await requestToPromise(tx.objectStore("rulesets").delete(id));
  });
}

export async function saveRulesetCategory(item: RulesetCategory): Promise<void> {
  await ensureCourseDataReady();
  if (!item.name.trim() || !item.code.trim()) throw new Error("La catégorie doit avoir un nom et un code.");
  validateValidityRange(item.effectiveFrom, item.effectiveTo);
  await withAppTransaction(["rulesets", "rulesetCategories"], "readwrite", async (tx) => {
    const existing = await requestToPromise(tx.objectStore("rulesetCategories").get(item.id)) as RulesetCategory | undefined;
    if (existing && existing.rulesetId !== item.rulesetId) throw new Error("Une catégorie existante ne peut pas être transférée vers un autre règlement.");
    if (!(await requestToPromise(tx.objectStore("rulesets").get(item.rulesetId)))) throw new Error("Règlement introuvable.");
    const all = await requestToPromise(tx.objectStore("rulesetCategories").index("rulesetId").getAll(item.rulesetId)) as RulesetCategory[];
    if (all.some((other) => other.id !== item.id && other.code.toLowerCase() === item.code.trim().toLowerCase())) throw new Error("Ce code de catégorie existe déjà dans le règlement.");
    await requestToPromise(tx.objectStore("rulesetCategories").put({ ...item, code: item.code.trim(), name: item.name.trim(), updatedAt: now() }));
  });
}

export async function deleteRulesetCategory(id: string): Promise<void> {
  await ensureCourseDataReady();
  await withAppTransaction(["rulesetCategories", "scoringRules", "activityRulesetSnapshots", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const [rules, snaps, courseSnaps] = await Promise.all([
      requestToPromise(tx.objectStore("scoringRules").getAll()) as Promise<ScoringRule[]>,
      requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as Promise<ActivityRulesetSnapshot[]>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
    ]);
    if (rules.some((item) => item.categoryId === id) || snaps.some((item) => item.configuration.categories?.some((cat) => cat.id === id)) || courseSnaps.some((item) => item.rulesetSnapshot?.configuration.categories?.some((cat) => cat.id === id))) throw new Error("Cette catégorie est référencée par un barème ou un instantané historique.");
    await requestToPromise(tx.objectStore("rulesetCategories").delete(id));
  });
}

export async function saveScoringRule(item: ScoringRule): Promise<void> {
  await ensureCourseDataReady();
  if (!Number.isFinite(item.points)) throw new Error("La valeur du barème doit être un nombre valide.");
  validateValidityRange(item.effectiveFrom, item.effectiveTo);
  await withAppTransaction(["rulesets", "rulesetCategories", "targetTypes", "targetZones", "scoringRules"], "readwrite", async (tx) => {
    const [ruleset, category, targetType, zone] = await Promise.all([
      requestToPromise(tx.objectStore("rulesets").get(item.rulesetId)),
      requestToPromise(tx.objectStore("rulesetCategories").get(item.categoryId)) as Promise<RulesetCategory | undefined>,
      requestToPromise(tx.objectStore("targetTypes").get(item.targetTypeId)) as Promise<TargetType | undefined>,
      requestToPromise(tx.objectStore("targetZones").get(item.targetZoneId)) as Promise<TargetZone | undefined>,
    ]);
    if (!ruleset || !category || category.rulesetId !== item.rulesetId || !targetType || (targetType.rulesetId && targetType.rulesetId !== item.rulesetId) || !zone || zone.targetTypeId !== item.targetTypeId) throw new Error("Le règlement, la catégorie, le type et la zone du barème doivent être cohérents.");
    await requestToPromise(tx.objectStore("scoringRules").put({ ...item, updatedAt: now() }));
  });
}

export async function deleteScoringRule(id: string): Promise<void> {
  await ensureCourseDataReady();
  await withAppTransaction(["scoringRules", "activityRulesetSnapshots", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const [snaps, courseSnaps] = await Promise.all([
      requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as Promise<ActivityRulesetSnapshot[]>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
    ]);
    if (snaps.some((snap) => snap.configuration.scoringRules.some((rule) => rule.id === id)) || courseSnaps.some((snap) => snap.rulesetSnapshot?.configuration.scoringRules.some((rule) => rule.id === id))) throw new Error("Cette règle est conservée dans un instantané historique.");
    await requestToPromise(tx.objectStore("scoringRules").delete(id));
  });
}

export async function saveTargetType(item: TargetType): Promise<void> {
  await ensureCourseDataReady();
  if (!item.code.trim() || !item.name.trim()) throw new Error("Le type de cible doit avoir un code et un nom.");
  await withAppTransaction(["targetTypes", "rulesets", "scoringRules", "activityTargets", "activityTargetComponents"], "readwrite", async (tx) => {
    const existing = await requestToPromise(tx.objectStore("targetTypes").get(item.id)) as TargetType | undefined;
    if (item.rulesetId && !(await requestToPromise(tx.objectStore("rulesets").get(item.rulesetId)))) throw new Error("Le règlement associé au type de cible n'existe pas.");
    if (existing && existing.rulesetId !== item.rulesetId) {
      const [rules, targets, components] = await Promise.all([
        requestToPromise(tx.objectStore("scoringRules").getAll()) as Promise<ScoringRule[]>,
        requestToPromise(tx.objectStore("activityTargets").getAll()) as Promise<ActivityTarget[]>,
        requestToPromise(tx.objectStore("activityTargetComponents").getAll()) as Promise<ActivityTargetComponent[]>,
      ]);
      if (rules.some((rule) => rule.targetTypeId === item.id) || targets.some((target) => target.kind === "simple" && target.targetTypeId === item.id) || components.some((component) => component.targetTypeId === item.id)) throw new Error("Le règlement d'un type de cible utilisé ne peut pas être modifié.");
    }
    const all = await requestToPromise(tx.objectStore("targetTypes").getAll()) as TargetType[];
    if (all.some((other) => other.id !== item.id && other.code.toLowerCase() === item.code.trim().toLowerCase())) throw new Error("Ce code de type de cible existe déjà.");
    await requestToPromise(tx.objectStore("targetTypes").put({ ...item, code: item.code.trim(), name: item.name.trim(), updatedAt: now() }));
  });
}

export async function deleteTargetType(id: string): Promise<void> {
  await ensureCourseDataReady();
  await withAppTransaction(["targetTypes", "targetConfigurations", "targetZones", "scoringRules", "activityTargets", "activityTargetComponents", "activityRulesetSnapshots", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const [configs, zones, rules, targets, components, snaps, courseSnaps] = await Promise.all([
      requestToPromise(tx.objectStore("targetConfigurations").getAll()) as Promise<TargetConfiguration[]>,
      requestToPromise(tx.objectStore("targetZones").getAll()) as Promise<TargetZone[]>,
      requestToPromise(tx.objectStore("scoringRules").getAll()) as Promise<ScoringRule[]>,
      requestToPromise(tx.objectStore("activityTargets").getAll()) as Promise<ActivityTarget[]>,
      requestToPromise(tx.objectStore("activityTargetComponents").getAll()) as Promise<ActivityTargetComponent[]>,
      requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as Promise<ActivityRulesetSnapshot[]>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
    ]);
    if (configs.some((item) => item.targetTypeId === id) || zones.some((item) => item.targetTypeId === id) || rules.some((item) => item.targetTypeId === id) || targets.some((item) => item.kind === "simple" && item.targetTypeId === id) || components.some((item) => item.targetTypeId === id) || snaps.some((item) => item.configuration.targetTypes?.some((type) => type.id === id)) || courseSnaps.some((item) => item.targets.some((target) => target.targetType?.id === id || target.components.some((component) => component.targetType?.id === id)))) throw new Error("Ce type de cible est encore utilisé par une configuration ou un historique.");
    await requestToPromise(tx.objectStore("targetTypes").delete(id));
  });
}

export async function saveTargetConfiguration(item: TargetConfiguration): Promise<void> {
  await ensureCourseDataReady();
  if (!item.code.trim() || !item.name.trim()) throw new Error("La configuration doit avoir un code et un nom.");
  await withAppTransaction(["targetTypes", "mediaAssets", "targetConfigurations"], "readwrite", async (tx) => {
    const existing = await requestToPromise(tx.objectStore("targetConfigurations").get(item.id)) as TargetConfiguration | undefined;
    if (existing && existing.targetTypeId !== item.targetTypeId) throw new Error("Une configuration existante ne peut pas être transférée vers un autre type de cible.");
    if (!(await requestToPromise(tx.objectStore("targetTypes").get(item.targetTypeId)))) throw new Error("Le type de cible associé n'existe pas.");
    if (item.imageAssetId && !(await requestToPromise(tx.objectStore("mediaAssets").get(item.imageAssetId)))) throw new Error("L'image locale associée n'existe pas.");
    const configs = await requestToPromise(tx.objectStore("targetConfigurations").index("targetTypeId").getAll(item.targetTypeId)) as TargetConfiguration[];
    if (configs.some((other) => other.id !== item.id && other.code.toLowerCase() === item.code.trim().toLowerCase())) throw new Error("Ce code de configuration existe déjà pour ce type.");
    await requestToPromise(tx.objectStore("targetConfigurations").put({ ...item, code: item.code.trim(), name: item.name.trim(), updatedAt: now() }));
  });
}

export async function deleteTargetConfiguration(id: string): Promise<void> {
  await ensureCourseDataReady();
  await withAppTransaction(["targetConfigurations", "activityTargets", "activityTargetComponents", "activityRulesetSnapshots", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const [targets, components, rulesets, courses] = await Promise.all([
      requestToPromise(tx.objectStore("activityTargets").getAll()) as Promise<ActivityTarget[]>,
      requestToPromise(tx.objectStore("activityTargetComponents").getAll()) as Promise<ActivityTargetComponent[]>,
      requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as Promise<ActivityRulesetSnapshot[]>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
    ]);
    if (targets.some((item) => item.targetConfigurationId === id) || components.some((item) => item.targetConfigurationId === id) || rulesets.some((item) => item.configuration.targetConfigurations?.some((config) => config.id === id)) || courses.some((item) => item.targets.some((target) => target.targetConfiguration?.id === id || target.components.some((component) => component.targetConfiguration?.id === id)))) throw new Error("Cette configuration est référencée par une cible ou un instantané historique.");
    await requestToPromise(tx.objectStore("targetConfigurations").delete(id));
  });
}

export async function saveTargetZone(item: TargetZone): Promise<void> {
  await ensureCourseDataReady();
  if (!item.code.trim() || !item.name.trim() || !Number.isInteger(item.order) || item.order < 1) throw new Error("La zone doit avoir un code, un nom et un ordre positif.");
  await withAppTransaction(["targetTypes", "targetZones"], "readwrite", async (tx) => {
    const existing = await requestToPromise(tx.objectStore("targetZones").get(item.id)) as TargetZone | undefined;
    if (existing && existing.targetTypeId !== item.targetTypeId) throw new Error("Une zone existante ne peut pas être transférée vers un autre type de cible.");
    if (!(await requestToPromise(tx.objectStore("targetTypes").get(item.targetTypeId)))) throw new Error("Le type de cible associé n'existe pas.");
    const zones = await requestToPromise(tx.objectStore("targetZones").index("targetTypeId").getAll(item.targetTypeId)) as TargetZone[];
    if (zones.some((other) => other.id !== item.id && (other.code.toLowerCase() === item.code.trim().toLowerCase() || other.order === item.order))) throw new Error("Les codes et ordres de zones doivent être uniques pour un type de cible.");
    await requestToPromise(tx.objectStore("targetZones").put({ ...item, code: item.code.trim(), name: item.name.trim(), updatedAt: now() }));
  });
}

export async function deleteTargetZone(id: string): Promise<void> {
  await ensureCourseDataReady();
  await withAppTransaction(["targetZones", "scoringRules", "shootingFormats", "activityRulesetSnapshots", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const [rules, formats, snapshots, courseSnapshots] = await Promise.all([
      requestToPromise(tx.objectStore("scoringRules").getAll()) as Promise<ScoringRule[]>,
      requestToPromise(tx.objectStore("shootingFormats").getAll()) as Promise<ShootingFormat[]>,
      requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as Promise<ActivityRulesetSnapshot[]>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
    ]);
    if (rules.some((item) => item.targetZoneId === id) || formats.some((item) => item.arrowScoringOverrides?.some((override) => override.targetZoneId === id)) || snapshots.some((item) => item.configuration.targetZones.some((zone) => zone.id === id) || item.configuration.scoringRules.some((rule) => rule.targetZoneId === id)) || courseSnapshots.some((item) => item.rulesetSnapshot?.configuration.targetZones.some((zone) => zone.id === id))) throw new Error("Cette zone est utilisée par un barème, un format ou un instantané.");
    await requestToPromise(tx.objectStore("targetZones").delete(id));
  });
}

export async function saveShootingFormat(item: ShootingFormat): Promise<void> {
  await ensureCourseDataReady();
  if (!item.code.trim() || !item.name.trim() || !Number.isInteger(item.arrowsPerShootingUnit) || item.arrowsPerShootingUnit < 1) throw new Error("Le format doit avoir un code, un nom et un nombre de flèches positif.");
  await withAppTransaction(["rulesets", "targetZones", "shootingFormats", "activityTargetShootingConfigurations", "activityCourses"], "readwrite", async (tx) => {
    const existing = await requestToPromise(tx.objectStore("shootingFormats").get(item.id)) as ShootingFormat | undefined;
    if (existing && existing.rulesetId !== item.rulesetId) {
      const [targetConfigurations, courses] = await Promise.all([
        requestToPromise(tx.objectStore("activityTargetShootingConfigurations").getAll()) as Promise<Array<{ shootingFormatId: string }>>,
        requestToPromise(tx.objectStore("activityCourses").getAll()) as Promise<ActivityCourse[]>,
      ]);
      if (targetConfigurations.some((configuration) => configuration.shootingFormatId === item.id) || courses.some((course) => course.shootingFormatId === item.id)) throw new Error("Le règlement d'un format de tir utilisé ne peut pas être modifié.");
    }
    if (!(await requestToPromise(tx.objectStore("rulesets").get(item.rulesetId)))) throw new Error("Règlement introuvable.");
    for (const override of item.arrowScoringOverrides ?? []) if (!Number.isInteger(override.shotNumber) || override.shotNumber < 1 || !Number.isFinite(override.points) || !(await requestToPromise(tx.objectStore("targetZones").get(override.targetZoneId)))) throw new Error("Une adaptation de score référence une flèche ou une zone invalide.");
    const formats = await requestToPromise(tx.objectStore("shootingFormats").index("rulesetId").getAll(item.rulesetId)) as ShootingFormat[];
    if (formats.some((other) => other.id !== item.id && other.code.toLowerCase() === item.code.trim().toLowerCase())) throw new Error("Ce code de format existe déjà pour ce règlement.");
    await requestToPromise(tx.objectStore("shootingFormats").put({ ...item, code: item.code.trim(), name: item.name.trim(), updatedAt: now() }));
  });
}

export async function deleteShootingFormat(id: string): Promise<void> {
  await ensureCourseDataReady();
  await withAppTransaction(["shootingFormats", "activityTargetShootingConfigurations", "activityCourses", "activityRulesetSnapshots", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const [configs, courses, snapshots, courseSnapshots] = await Promise.all([
      requestToPromise(tx.objectStore("activityTargetShootingConfigurations").getAll()),
      requestToPromise(tx.objectStore("activityCourses").getAll()) as Promise<ActivityCourse[]>,
      requestToPromise(tx.objectStore("activityRulesetSnapshots").getAll()) as Promise<ActivityRulesetSnapshot[]>,
      requestToPromise(tx.objectStore("activityCourseSnapshots").getAll()) as Promise<ActivityCourseSnapshot[]>,
    ]);
    if ((configs as Array<{ shootingFormatId: string }>).some((item) => item.shootingFormatId === id) || courses.some((item) => item.shootingFormatId === id) || snapshots.some((item) => item.configuration.shootingFormats?.some((format) => format.id === id)) || courseSnapshots.some((item) => item.targets.some((target) => target.shootingConfigurations.some((config) => config.configuration.shootingFormatId === id)))) throw new Error("Ce format de tir est conservé par une cible, un parcours ou un instantané.");
    await requestToPromise(tx.objectStore("shootingFormats").delete(id));
  });
}
