"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { recordPriorCollegialApplicationDecision } from "@/lib/v2/organizations/membership-application-admin-service";

export async function recordOrganizationApplicationDecisionAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const applicationId = String(formData.get("application_id") ?? "");
  const outcome = String(formData.get("outcome") ?? "");
  const decidedOn = String(formData.get("decided_on") ?? "");
  const competentBody = String(formData.get("competent_body") ?? "");
  const sourceReference = String(formData.get("source_reference") ?? "");
  const membershipEffectiveOn = String(formData.get("membership_effective_on") ?? "");

  try {
    const supabase = await createClient();
    await recordPriorCollegialApplicationDecision(supabase, {
      applicationId,
      outcome: outcome as "approved" | "refused",
      decidedOn,
      competentBody,
      sourceReference,
      membershipEffectiveOn: outcome === "approved" ? membershipEffectiveOn : null,
    });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/adhesions?erreur=decision`);
  }

  revalidatePath(`/v2/organisations/${organizationId}/adhesions`);
  revalidatePath("/v2/organisations");
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/adhesions?enregistre=1`);
}
