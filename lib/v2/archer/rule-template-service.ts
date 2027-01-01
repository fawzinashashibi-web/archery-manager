import type { ActivityRulesetSnapshot } from "@/lib/models";

export type ArcherTrainingRuleTemplate = {
  id: string;
  template_name: string;
  regulation: "amical" | "fed-fftl" | "fed-ffta";
  configuration_snapshot: ActivityRulesetSnapshot;
  created_at: string;
  updated_at: string;
};

type RpcClient = {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function parseTemplate(value: unknown): ArcherTrainingRuleTemplate {
  if (!isRecord(value) || typeof value.id !== "string" ||
    typeof value.template_name !== "string" ||
    !["amical", "fed-fftl", "fed-ffta"].includes(String(value.regulation)) ||
    !isRecord(value.configuration_snapshot) ||
    !isRecord(value.configuration_snapshot.configuration) ||
    !Array.isArray(value.configuration_snapshot.configuration.shootingFormats) ||
    !Array.isArray(value.configuration_snapshot.configuration.categories) ||
    !Array.isArray(value.configuration_snapshot.configuration.targetTypes) ||
    !Array.isArray(value.configuration_snapshot.configuration.targetConfigurations) ||
    !Array.isArray(value.configuration_snapshot.configuration.targetZones) ||
    !Array.isArray(value.configuration_snapshot.configuration.scoringRules) ||
    typeof value.created_at !== "string" || typeof value.updated_at !== "string") {
    throw new Error("La bibliothèque a renvoyé un modèle de règlement invalide.");
  }
  return value as unknown as ArcherTrainingRuleTemplate;
}

export async function listMyArcherTrainingRuleTemplates(client: RpcClient): Promise<ArcherTrainingRuleTemplate[]> {
  const result = await client.rpc("list_my_archer_training_rule_templates");
  if (result.error) throw new Error(result.error.message);
  if (!Array.isArray(result.data)) throw new Error("La bibliothèque de règlements est indisponible.");
  return result.data.map(parseTemplate);
}

function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isNonNegativeNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isValidSnapshot(value: unknown): value is ActivityRulesetSnapshot {
  if (!isRecord(value) || !isRecord(value.configuration)) return false;
  const config = value.configuration;
  const arrays = ["categories", "targetTypes", "targetConfigurations", "targetZones", "scoringRules", "shootingFormats"];
  if (arrays.some((key) => !Array.isArray(config[key]))) return false;

  const categories = config.categories as unknown[];
  const targetTypes = config.targetTypes as unknown[];
  const configurations = config.targetConfigurations as unknown[];
  const zones = config.targetZones as unknown[];
  const rules = config.scoringRules as unknown[];
  const formats = config.shootingFormats as unknown[];
  if (!categories.length || !targetTypes.length || !configurations.length || !zones.length || !rules.length || !formats.length) return false;

  const categoryIds = new Set<string>();
  for (const item of categories) {
    if (!isRecord(item) || !hasText(item.id) || !hasText(item.name) ||
      (item.code !== undefined && !hasText(item.code)) || categoryIds.has(item.id)) return false;
    categoryIds.add(item.id);
  }

  const typeIds = new Set<string>();
  for (const item of targetTypes) {
    if (!isRecord(item) || !hasText(item.id) || !hasText(item.code) || !hasText(item.name) ||
      !["3d", "paper", "other"].includes(String(item.category)) || typeIds.has(item.id)) return false;
    typeIds.add(item.id);
  }

  const configurationIds = new Set<string>();
  for (const item of configurations) {
    if (!isRecord(item) || !hasText(item.id) || configurationIds.has(item.id) ||
      !typeIds.has(String(item.targetTypeId)) || !hasText(item.code) || !hasText(item.name)) return false;
    configurationIds.add(item.id);
  }

  const zoneIds = new Set<string>();
  for (const item of zones) {
    if (!isRecord(item) || !hasText(item.id) || !typeIds.has(String(item.targetTypeId)) ||
      !hasText(item.code) || !hasText(item.name) || typeof item.isSpot !== "boolean" ||
      zoneIds.has(item.id)) return false;
    zoneIds.add(item.id);
  }

  const ruleIds = new Set<string>();
  for (const item of rules) {
    if (!isRecord(item) || !hasText(item.id) || ruleIds.has(item.id) ||
      !categoryIds.has(String(item.categoryId)) || !zoneIds.has(String(item.targetZoneId)) ||
      !typeIds.has(String(item.targetTypeId)) || !["hit", "miss"].includes(String(item.result)) ||
      !isNonNegativeNumber(item.points)) return false;
    ruleIds.add(item.id);
    const zone = zones.find((candidate) => isRecord(candidate) && candidate.id === item.targetZoneId);
    if (!isRecord(zone) || zone.targetTypeId !== item.targetTypeId) return false;
  }

  const formatIds = new Set<string>();
  for (const item of formats) {
    if (!isRecord(item) || !hasText(item.id) || formatIds.has(item.id) ||
      !hasText(item.code) || !hasText(item.name) ||
      !Number.isInteger(item.arrowsPerShootingUnit) || Number(item.arrowsPerShootingUnit) < 1 ||
      Number(item.arrowsPerShootingUnit) > 12 || !["fixed", "up_to"].includes(String(item.arrowsMode)) ||
      typeof item.stopAfterScoringHit !== "boolean" || !["sum", "first_hit"].includes(String(item.scoreAggregation)) ||
      !isRecord(item.spotCounting) || typeof item.spotCounting.enabled !== "boolean" ||
      (item.arrowScoringOverrides !== undefined && !Array.isArray(item.arrowScoringOverrides))) return false;
    formatIds.add(item.id);
    const overrides = (item.arrowScoringOverrides ?? []) as unknown[];
    for (const override of overrides) {
      if (!isRecord(override) || !Number.isInteger(override.shotNumber) ||
        Number(override.shotNumber) < 1 || Number(override.shotNumber) > 12 ||
        !zoneIds.has(String(override.targetZoneId)) || !isNonNegativeNumber(override.points)) return false;
    }
  }

  return true;
}

export async function saveMyArcherTrainingRuleTemplate(client: RpcClient, input: {
  templateName: string;
  regulation: ArcherTrainingRuleTemplate["regulation"];
  configurationSnapshot: ActivityRulesetSnapshot;
  templateId?: string;
}): Promise<string> {
  const name = input.templateName.trim();
  const snapshot: unknown = input.configurationSnapshot;
  if (name.length < 1 || name.length > 120 ||
    (input.templateId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.templateId)) ||
    !["amical", "fed-fftl", "fed-ffta"].includes(input.regulation) ||
    !isValidSnapshot(snapshot)) {
    throw new Error("Le nom ou le contenu du modèle est invalide.");
  }
  const result = await client.rpc("save_my_archer_training_rule_template", {
    p_template_name: name,
    p_regulation: input.regulation,
    p_configuration_snapshot: snapshot,
    p_template_id: input.templateId ?? null,
  });
  if (result.error) throw new Error(result.error.message);
  if (typeof result.data !== "string") throw new Error("L'enregistrement du modèle n'a pas abouti.");
  return result.data;
}

export async function deleteMyArcherTrainingRuleTemplate(client: RpcClient, templateId: string): Promise<void> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(templateId)) {
    throw new Error("Identifiant de modèle invalide.");
  }
  const result = await client.rpc("delete_my_archer_training_rule_template", { p_template_id: templateId });
  if (result.error) throw new Error(result.error.message);
  if (result.data !== true) throw new Error("La suppression du modèle n'a pas abouti.");
}
