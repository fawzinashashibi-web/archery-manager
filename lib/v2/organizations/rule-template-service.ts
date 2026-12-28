import type { ActivityRulesetSnapshot } from "@/lib/models";

export type OrganizationRuleTemplate = {
  id: string;
  organization_id: string;
  template_name: string;
  regulation: "amical" | "fed-fftl" | "fed-ffta";
  configuration_snapshot: ActivityRulesetSnapshot;
  created_at: string;
  updated_at: string;
};

type RpcClient = {
  rpc(name: string, args?: Record<string, unknown>): PromiseLike<{
    data: unknown;
    error: { message: string; code?: string } | null;
  }>;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REGULATIONS = ["amical", "fed-fftl", "fed-ffta"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function hasText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
function nonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
function validSnapshot(value: unknown): value is ActivityRulesetSnapshot {
  if (!isRecord(value) || !isRecord(value.configuration)) return false;
  const config = value.configuration;
  const keys = ["categories", "targetTypes", "targetConfigurations", "targetZones", "scoringRules", "shootingFormats"];
  if (keys.some((key) => !Array.isArray(config[key]))) return false;
  const categories = config.categories as unknown[];
  const types = config.targetTypes as unknown[];
  const targetConfigurations = config.targetConfigurations as unknown[];
  const zones = config.targetZones as unknown[];
  const rules = config.scoringRules as unknown[];
  const formats = config.shootingFormats as unknown[];
  if (![categories, types, targetConfigurations, zones, rules, formats].every((items) => items.length > 0)) return false;

  const categoryIds = new Set<string>();
  for (const item of categories) {
    if (!isRecord(item) || !hasText(item.id) || !hasText(item.name) ||
      (item.code !== undefined && !hasText(item.code)) || categoryIds.has(item.id)) return false;
    categoryIds.add(item.id);
  }
  const typeIds = new Set<string>();
  for (const item of types) {
    if (!isRecord(item) || !hasText(item.id) || !hasText(item.code) || !hasText(item.name) ||
      !["3d", "paper", "other"].includes(String(item.category)) || typeIds.has(item.id)) return false;
    typeIds.add(item.id);
  }
  const configurationIds = new Set<string>();
  for (const item of targetConfigurations) {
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
      !categoryIds.has(String(item.categoryId)) || !typeIds.has(String(item.targetTypeId)) ||
      !zoneIds.has(String(item.targetZoneId)) || !["hit", "miss"].includes(String(item.result)) ||
      !nonNegative(item.points)) return false;
    ruleIds.add(item.id);
    const zone = zones.find((candidate) => isRecord(candidate) && candidate.id === item.targetZoneId);
    if (!isRecord(zone) || zone.targetTypeId !== item.targetTypeId) return false;
  }
  const formatIds = new Set<string>();
  for (const item of formats) {
    if (!isRecord(item) || !hasText(item.id) || formatIds.has(item.id) ||
      !hasText(item.code) || !hasText(item.name) || !Number.isInteger(item.arrowsPerShootingUnit) ||
      Number(item.arrowsPerShootingUnit) < 1 || Number(item.arrowsPerShootingUnit) > 12 ||
      !["fixed", "up_to"].includes(String(item.arrowsMode)) ||
      typeof item.stopAfterScoringHit !== "boolean" || !["sum", "first_hit"].includes(String(item.scoreAggregation)) ||
      !isRecord(item.spotCounting) || typeof item.spotCounting.enabled !== "boolean" ||
      (item.arrowScoringOverrides !== undefined && !Array.isArray(item.arrowScoringOverrides))) return false;
    formatIds.add(item.id);
    for (const override of (item.arrowScoringOverrides ?? []) as unknown[]) {
      if (!isRecord(override) || !Number.isInteger(override.shotNumber) ||
        Number(override.shotNumber) < 1 || Number(override.shotNumber) > 12 ||
        !zoneIds.has(String(override.targetZoneId)) || !nonNegative(override.points)) return false;
    }
  }
  return true;
}
function parseTemplate(value: unknown): OrganizationRuleTemplate {
  if (!isRecord(value) || typeof value.id !== "string" || !UUID.test(value.id) ||
    typeof value.organization_id !== "string" || !UUID.test(value.organization_id) ||
    !hasText(value.template_name) || !REGULATIONS.includes(value.regulation as typeof REGULATIONS[number]) ||
    !validSnapshot(value.configuration_snapshot) ||
    typeof value.created_at !== "string" || typeof value.updated_at !== "string") {
    throw new Error("La bibliothèque de l’Organisation a renvoyé un modèle invalide.");
  }
  return value as unknown as OrganizationRuleTemplate;
}
export async function listOrganizationRuleTemplates(client: RpcClient, organizationId: string): Promise<OrganizationRuleTemplate[]> {
  if (!UUID.test(organizationId)) throw new Error("Identifiant d’Organisation invalide.");
  const result = await client.rpc("list_organization_rule_templates", { p_organization_id: organizationId });
  if (result.error) throw new Error(result.error.message);
  if (!Array.isArray(result.data)) throw new Error("La bibliothèque de formats de l’Organisation est indisponible.");
  return result.data.map(parseTemplate);
}
export async function saveOrganizationRuleTemplate(client: RpcClient, input: {
  organizationId: string; templateName: string; regulation: OrganizationRuleTemplate["regulation"];
  configurationSnapshot: ActivityRulesetSnapshot; templateId?: string;
}): Promise<string> {
  const name = input.templateName.trim();
  if (!UUID.test(input.organizationId) || name.length < 1 || name.length > 120 ||
    !REGULATIONS.includes(input.regulation) ||
    (input.templateId !== undefined && !UUID.test(input.templateId)) ||
    !validSnapshot(input.configurationSnapshot)) throw new Error("Le nom ou le contenu du format est invalide.");
  const result = await client.rpc("save_organization_rule_template", {
    p_organization_id: input.organizationId, p_template_name: name, p_regulation: input.regulation,
    p_configuration_snapshot: input.configurationSnapshot, p_template_id: input.templateId ?? null,
  });
  if (result.error) throw new Error(result.error.message);
  if (typeof result.data !== "string" || !UUID.test(result.data)) throw new Error("L’enregistrement du format n’a pas abouti.");
  return result.data;
}
export async function deleteOrganizationRuleTemplate(client: RpcClient, organizationId: string, templateId: string): Promise<void> {
  if (!UUID.test(organizationId) || !UUID.test(templateId)) throw new Error("Identifiant de format invalide.");
  const result = await client.rpc("delete_organization_rule_template", {
    p_organization_id: organizationId, p_template_id: templateId,
  });
  if (result.error) throw new Error(result.error.message);
  if (result.data !== true) throw new Error("La suppression du format n’a pas abouti.");
}
