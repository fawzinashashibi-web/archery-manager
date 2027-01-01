"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { endOrganizationMembershipByPresident, resignFromOrganization } from "@/lib/v2/organizations/member-admin-service";
export async function endOrganizationMembershipByPresidentAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const membershipId = String(formData.get("membership_id") ?? "");
  const reason = String(formData.get("reason") ?? "");
  const sourceReference = String(formData.get("source_reference") ?? "");
  try {
    const supabase = await createClient();
    await endOrganizationMembershipByPresident(supabase, { organizationId, membershipId, reason, sourceReference });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?erreur=retrait`);
  }
  revalidatePath(`/v2/organisations/${organizationId}/membres`);
  revalidatePath(`/v2/organisations/${organizationId}/responsables`);
  revalidatePath("/v2/organisations");
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?retire=1`);
}
export async function resignFromOrganizationAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const effectiveOn = String(formData.get("effective_on") ?? "");
  if (formData.get("confirm_resignation") !== "yes") {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?erreur=confirmation`);
  }
  try {
    const supabase = await createClient();
    await resignFromOrganization(supabase, organizationId, effectiveOn);
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?erreur=demission`);
  }
  revalidatePath(`/v2/organisations/${organizationId}/membres`);
  revalidatePath(`/v2/organisations/${organizationId}/responsables`);
  revalidatePath("/v2/organisations");
  redirect("/v2/organisations?demission=1");
}
