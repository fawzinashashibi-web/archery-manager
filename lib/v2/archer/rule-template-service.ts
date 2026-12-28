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

export async function saveMyArcherTrainingRuleTemplate(client: RpcClient, input: {
  templateName: string;
  regulation: ArcherTrainingRuleTemplate["regulation"];
  configurationSnapshot: ActivityRulesetSnapshot;
  templateId?: string;
}): Promise<string> {
  const name = input.templateName.trim();
  const snapshot = input.configurationSnapshot;
  if (name.length < 1 || name.length > 120 ||
    (input.templateId !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.templateId)) ||
    !["amical", "fed-fftl", "fed-ffta"].includes(input.regulation) ||
    !isRecord(snapshot) || !isRecord(snapshot.configuration)) {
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
