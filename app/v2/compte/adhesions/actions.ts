"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { withdrawMembershipApplication } from "@/lib/v2/organizations/membership-application-service";

export async function withdrawMembershipApplicationAction(formData: FormData): Promise<void> {
  const applicationId = String(formData.get("application_id") ?? "");
  try {
    const supabase = await createClient();
    await withdrawMembershipApplication(supabase, applicationId);
  } catch {
    redirect("/v2/compte/adhesions?erreur=retrait");
  }
  redirect("/v2/compte/adhesions?retire=1");
}
