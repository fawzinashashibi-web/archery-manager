"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createLocalOrganizationMemberRecord, transitionLocalOrganizationMemberPeriod, updateLocalOrganizationMemberRecord } from "@/lib/v2/organizations/local-member-record-service";

export async function createLocalOrganizationMemberRecordAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const firstName = String(formData.get("first_name") ?? "");
  const lastName = String(formData.get("last_name") ?? "");
  const email = String(formData.get("email") ?? "");
  const phone = String(formData.get("phone") ?? "");
  const joinedOn = String(formData.get("joined_on") ?? "");
  const decidedOn = String(formData.get("decided_on") ?? "");
  const competentBody = String(formData.get("competent_body") ?? "");
  const sourceReference = String(formData.get("source_reference") ?? "");

  try {
    const supabase = await createClient();
    await createLocalOrganizationMemberRecord(supabase, {
      organizationId,
      firstName,
      lastName,
      email,
      phone,
      joinedOn,
      decidedOn,
      competentBody,
      sourceReference,
    });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?local=erreur`);
  }

  revalidatePath(`/v2/organisations/${organizationId}/membres`);
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?local=cree`);
}

export async function updateLocalOrganizationMemberRecordAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const recordId = String(formData.get("record_id") ?? "");
  const firstName = String(formData.get("first_name") ?? "");
  const lastName = String(formData.get("last_name") ?? "");
  const email = String(formData.get("email") ?? "");
  const phone = String(formData.get("phone") ?? "");

  try {
    const supabase = await createClient();
    await updateLocalOrganizationMemberRecord(supabase, {
      organizationId,
      recordId,
      firstName,
      lastName,
      email,
      phone,
    });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?local=erreur-modification`);
  }

  revalidatePath(`/v2/organisations/${organizationId}/membres`);
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?local=modifie`);
}


export async function transitionLocalOrganizationMemberPeriodAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const recordId = String(formData.get("record_id") ?? "");
  const action = String(formData.get("period_action") ?? "");
  const effectiveOn = String(formData.get("effective_on") ?? "");
  const decidedOn = String(formData.get("decided_on") ?? "");
  const competentBody = String(formData.get("competent_body") ?? "");
  const sourceReference = String(formData.get("source_reference") ?? "");

  try {
    if (action !== "end" && action !== "renew") throw new Error("Invalid period action");
    const supabase = await createClient();
    await transitionLocalOrganizationMemberPeriod(supabase, {
      organizationId,
      recordId,
      action,
      effectiveOn,
      ...(action === "renew" ? { decidedOn, competentBody, sourceReference } : {}),
    });
  } catch {
    redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?local=erreur-periode`);
  }

  revalidatePath(`/v2/organisations/${organizationId}/membres`);
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/membres?local=${action === "end" ? "periode-cloturee" : "periode-renouvelee"}`);
}
