"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteMyArcherTrainingRuleTemplate, saveMyArcherTrainingRuleTemplate } from "@/lib/v2/archer/rule-template-service";
import type { ActivityRulesetSnapshot } from "@/lib/models";

function value(formData: FormData, key: string): string {
  return String(formData.get(key) ?? "").trim();
}

export async function saveArcherTrainingRuleTemplateAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const sessionId = value(formData, "session_id");
  const templateName = value(formData, "template_name");
  const templateId = value(formData, "template_id");
  const regulation = value(formData, "regulation");
  const raw = value(formData, "configuration_snapshot");
  if (!sessionId || !templateName || templateName.length > 120 ||
    !["amical", "fed-fftl", "fed-ffta"].includes(regulation) || !raw || raw.length > 1_000_000) {
    redirect("/v2/archer/activites/entrainements");
  }
  let snapshot: unknown;
  try { snapshot = JSON.parse(raw); } catch { redirect("/v2/archer/activites/entrainements"); }
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) {
    redirect("/v2/archer/activites/entrainements");
  }
  const supabase = await createClient();
  try {
    await saveMyArcherTrainingRuleTemplate(supabase, {
      templateName,
      regulation: regulation as "amical" | "fed-fftl" | "fed-ffta",
      configurationSnapshot: snapshot as ActivityRulesetSnapshot,
      ...(templateId ? { templateId } : {}),
    });
  } catch {
    redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?erreur=bibliotheque`);
  }
  revalidatePath(`/v2/archer/seances/${sessionId}/parcours`);
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?modele-enregistre=1`);
}

export async function deleteArcherTrainingRuleTemplateAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const sessionId = value(formData, "session_id");
  const templateId = value(formData, "template_id");
  if (!sessionId || !templateId) redirect("/v2/archer/activites/entrainements");
  const supabase = await createClient();
  try { await deleteMyArcherTrainingRuleTemplate(supabase, templateId); }
  catch { redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?erreur=bibliotheque`); }
  revalidatePath(`/v2/archer/seances/${sessionId}/parcours`);
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/parcours?modele-supprime=1`);
}
