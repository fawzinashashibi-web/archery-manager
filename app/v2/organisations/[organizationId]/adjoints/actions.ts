"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import {
  appointOrganizationAdjunct,
  endOrganizationAdjunctAppointment,
  setOrganizationAdjunctActivation,
} from "@/lib/v2/organizations/adjunct-management-service";

const page = (organizationId: string) => `/v2/organisations/${encodeURIComponent(organizationId)}/adjoints`;

export async function appointOrganizationAdjunctAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  try {
    const supabase = await createClient();
    await appointOrganizationAdjunct(supabase, {
      organizationId,
      titularAssignmentId: String(formData.get("titular_assignment_id") ?? ""),
      adjunctAccountId: String(formData.get("adjunct_account_id") ?? ""),
      taskLabel: String(formData.get("task_label") ?? ""),
      taskDescription: String(formData.get("task_description") ?? ""),
    });
  } catch {
    redirect(`${page(organizationId)}?erreur=nomination`);
  }
  revalidatePath(page(organizationId));
  redirect(`${page(organizationId)}?nomme=1`);
}

export async function setOrganizationAdjunctActivationAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const activate = String(formData.get("activate") ?? "") === "true";
  try {
    const supabase = await createClient();
    await setOrganizationAdjunctActivation(supabase, {
      organizationId,
      delegationId: String(formData.get("delegation_id") ?? ""),
      activate,
      reason: String(formData.get("reason") ?? ""),
    });
  } catch {
    redirect(`${page(organizationId)}?erreur=activation`);
  }
  revalidatePath(page(organizationId));
  redirect(`${page(organizationId)}?activation=${activate ? "active" : "terminee"}`);
}

export async function endOrganizationAdjunctAppointmentAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  try {
    const supabase = await createClient();
    await endOrganizationAdjunctAppointment(supabase, {
      organizationId,
      delegationId: String(formData.get("delegation_id") ?? ""),
      reason: String(formData.get("reason") ?? ""),
    });
  } catch {
    redirect(`${page(organizationId)}?erreur=fin`);
  }
  revalidatePath(page(organizationId));
  redirect(`${page(organizationId)}?fin=1`);
}
