"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createOrganization, updateOrganizationDraft } from "@/lib/v2/organizations/organization-service";
import { saveMyOrganizationPublicProfile } from "@/lib/v2/organizations/organization-public-profile-service";

export async function createOrganizationAction(formData: FormData): Promise<void> {
  try {
    const supabase = await createClient();
    await createOrganization(supabase, {
      displayName: String(formData.get("display_name") ?? ""),
      legalName: String(formData.get("legal_name") ?? ""),
    });
  } catch {
    redirect("/v2/organisations/nouvelle?erreur=creation");
  }
  redirect("/v2/organisations?created=1");
}

export async function updateOrganizationDraftAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  try {
    const supabase = await createClient();
    await updateOrganizationDraft(supabase, {
      organizationId,
      displayName: String(formData.get("display_name") ?? ""),
      legalName: String(formData.get("legal_name") ?? ""),
    });
  } catch {
    redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/modifier?erreur=modification");
  }
  redirect("/v2/organisations?updated=1");
}

export async function saveOrganizationPublicProfileAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  try {
    const supabase = await createClient();
    await saveMyOrganizationPublicProfile(supabase, {
      organizationId,
      acronym: String(formData.get("acronym") ?? ""),
      initials: String(formData.get("initials") ?? ""),
      city: String(formData.get("city") ?? ""),
      currentPresidentName: String(formData.get("current_president_name") ?? ""),
      publicContactEmail: String(formData.get("public_contact_email") ?? ""),
      logoUrl: (await getMyOrganizationPublicProfile(supabase, organizationId)).logoUrl,
      publicPhone: String(formData.get("public_phone") ?? "") || null,
      website: String(formData.get("website") ?? "") || null,
      description: String(formData.get("description") ?? "") || null,
      phoneIsPublic: formData.get("phone_is_public") === "on",
      websiteIsPublic: formData.get("website_is_public") === "on",
      descriptionIsPublic: formData.get("description_is_public") === "on",
    });
  } catch {
    redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/profil-public?erreur=enregistrement");
  }
  redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/profil-public?enregistre=1");
}
