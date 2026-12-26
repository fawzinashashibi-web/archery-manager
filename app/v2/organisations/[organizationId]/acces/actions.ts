"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { manageOrganizationMemberAccess, type OrganizationMemberAccessAction } from "@/lib/v2/organizations/member-access-admin-service";

export async function manageOrganizationMemberAccessAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const membershipId = String(formData.get("membership_id") ?? "");
  const action = String(formData.get("action") ?? "") as OrganizationMemberAccessAction;
  const reason = String(formData.get("reason") ?? "");
  try {
    const supabase = await createClient();
    await manageOrganizationMemberAccess(supabase, { organizationId, membershipId, action, reason });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/acces?erreur=operation`);
  }
  revalidatePath(`/v2/organisations/${organizationId}/acces`);
  revalidatePath(`/v2/organisations`);
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/acces?operation=${action}`);
}
