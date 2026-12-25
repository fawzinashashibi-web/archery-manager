"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  createOrganization,
  updateOrganizationDraft,
} from "@/lib/v2/organizations/organization-service";

export async function createOrganizationAction(formData: FormData): Promise<void> {
  const displayName = String(formData.get("display_name") ?? "");
  const legalName = String(formData.get("legal_name") ?? "");

  try {
    const supabase = await createClient();
    await createOrganization(supabase, { displayName, legalName });
  } catch {
    redirect("/v2/organisations/nouvelle?erreur=creation");
  }

  redirect("/v2/organisations?created=1");
}

export async function updateOrganizationDraftAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const displayName = String(formData.get("display_name") ?? "");
  const legalName = String(formData.get("legal_name") ?? "");

  try {
    const supabase = await createClient();
    await updateOrganizationDraft(supabase, {
      organizationId,
      displayName,
      legalName,
    });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/modifier?erreur=modification`);
  }

  redirect("/v2/organisations?updated=1");
}
