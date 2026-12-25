"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createOrganization } from "@/lib/v2/organizations/organization-service";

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
