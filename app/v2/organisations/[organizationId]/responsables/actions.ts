"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  assignOrganizationResponsibility,
  endOrganizationResponsibility,
  type OrganizationResponsibilityCode,
} from "@/lib/v2/organizations/responsibility-management-service";

export async function assignOrganizationResponsibilityAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const accountId = String(formData.get("account_id") ?? "");
  const responsibilityCode = String(formData.get("responsibility_code") ?? "");
  try {
    const supabase = await createClient();
    await assignOrganizationResponsibility(supabase, {
      organizationId,
      accountId,
      responsibilityCode: responsibilityCode as OrganizationResponsibilityCode,
    });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/responsables?erreur=nomination`);
  }
  revalidatePath(`/v2/organisations/${organizationId}/responsables`);
  revalidatePath("/v2/organisations");
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/responsables?nomme=1`);
}

export async function endOrganizationResponsibilityAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const assignmentId = String(formData.get("assignment_id") ?? "");
  const reason = String(formData.get("reason") ?? "");
  try {
    const supabase = await createClient();
    await endOrganizationResponsibility(supabase, { organizationId, assignmentId, reason });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/responsables?erreur=retrait`);
  }
  revalidatePath(`/v2/organisations/${organizationId}/responsables`);
  revalidatePath("/v2/organisations");
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/responsables?retire=1`);
}

export async function setItAccessAdministrationAuthorizationAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const authorized = String(formData.get("authorized") ?? "") === "true";
  const reason = String(formData.get("reason") ?? "");
  try {
    const { setItAccessAdministrationAuthorization } = await import("@/lib/v2/organizations/it-access-administration-service");
    const supabase = await createClient();
    await setItAccessAdministrationAuthorization(supabase, { organizationId, authorized, reason });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/responsables?erreur=autorisation-informatique`);
  }
  revalidatePath(`/v2/organisations/${organizationId}/responsables`);
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/responsables?autorisation-informatique=${authorized ? "accordee" : "retiree"}`);
}
