"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createLocalOrganizationMemberRecord } from "@/lib/v2/organizations/local-member-record-service";

export async function createLocalOrganizationMemberRecordAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const firstName = String(formData.get("first_name") ?? "");
  const lastName = String(formData.get("last_name") ?? "");
  const email = String(formData.get("email") ?? "");
  const phone = String(formData.get("phone") ?? "");
  const joinedOn = String(formData.get("joined_on") ?? "");

  try {
    const supabase = await createClient();
    await createLocalOrganizationMemberRecord(supabase, {
      organizationId,
      firstName,
      lastName,
      email,
      phone,
      joinedOn,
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
    const { updateLocalOrganizationMemberRecord } = await import("@/lib/v2/organizations/local-member-record-service");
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
