"use server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createOrganization, updateOrganizationDraft } from "@/lib/v2/organizations/organization-service";
import { getMyOrganizationPublicProfile, saveMyOrganizationPublicProfile } from "@/lib/v2/organizations/organization-public-profile-service";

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


const ORGANIZATION_LOGO_BUCKET = "organization-logos";
const ORGANIZATION_LOGO_MAX_BYTES = 5 * 1024 * 1024;

async function readOrganizationLogo(file: File): Promise<{ contentType: string; bytes: Uint8Array }> {
  if (file.size < 1 || file.size > ORGANIZATION_LOGO_MAX_BYTES) {
    throw new Error("Le logo doit peser au maximum 5 Mo.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isPng = bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isWebp = bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (isPng) return { contentType: "image/png", bytes };
  if (isJpeg) return { contentType: "image/jpeg", bytes };
  if (isWebp) return { contentType: "image/webp", bytes };
  throw new Error("Format refusé : utilisez une image PNG, JPEG ou WebP.");
}

export async function uploadOrganizationLogoAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  try {
    const file = formData.get("logo_file");
    if (!(file instanceof File) || file.size === 0) throw new Error("Sélectionnez un fichier image.");
    const { contentType, bytes } = await readOrganizationLogo(file);
    const supabase = await createClient();
    const profile = await getMyOrganizationPublicProfile(supabase, organizationId);
    const path = organizationId + "/logo";
    const upload = await supabase.storage.from(ORGANIZATION_LOGO_BUCKET).upload(path, bytes, {
      upsert: true,
      contentType,
      cacheControl: "3600",
    });
    if (upload.error) throw upload.error;
    const { data } = supabase.storage.from(ORGANIZATION_LOGO_BUCKET).getPublicUrl(path);
    await saveMyOrganizationPublicProfile(supabase, {
      organizationId,
      acronym: profile.acronym,
      initials: profile.initials,
      city: profile.city,
      currentPresidentName: profile.currentPresidentName,
      publicContactEmail: profile.publicContactEmail,
      logoUrl: data.publicUrl,
      publicPhone: profile.publicPhone,
      website: profile.website,
      description: profile.description,
      phoneIsPublic: profile.phoneIsPublic,
      websiteIsPublic: profile.websiteIsPublic,
      descriptionIsPublic: profile.descriptionIsPublic,
    });
  } catch {
    redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/profil-public?erreur=logo");
  }
  redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/profil-public?logo=1");
}

export async function removeOrganizationLogoAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  try {
    const supabase = await createClient();
    const profile = await getMyOrganizationPublicProfile(supabase, organizationId);
    await saveMyOrganizationPublicProfile(supabase, {
      organizationId,
      acronym: profile.acronym,
      initials: profile.initials,
      city: profile.city,
      currentPresidentName: profile.currentPresidentName,
      publicContactEmail: profile.publicContactEmail,
      logoUrl: null,
      publicPhone: profile.publicPhone,
      website: profile.website,
      description: profile.description,
      phoneIsPublic: profile.phoneIsPublic,
      websiteIsPublic: profile.websiteIsPublic,
      descriptionIsPublic: profile.descriptionIsPublic,
    });
    const removal = await supabase.storage.from(ORGANIZATION_LOGO_BUCKET).remove([organizationId + "/logo"]);
    if (removal.error) throw removal.error;
  } catch {
    redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/profil-public?erreur=suppression-logo");
  }
  redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/profil-public?logo=retire");
}
