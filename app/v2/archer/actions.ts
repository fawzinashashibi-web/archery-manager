"use server";

import { createUuid } from "@/lib/uuid";
import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { isValidProfilePhotoFile } from "@/lib/v2/archer/profile-photo-validation";

export async function saveArcherProfilePhotoAction(formData: FormData): Promise<void> {
  const account = await requireCurrentAccount();
  const file = formData.get("profile_photo");
  if (!(file instanceof File)) {
    redirect("/v2/archer/identite?erreur=photo");
  }
  const fileBytes = new Uint8Array(await file.arrayBuffer());
  if (!isValidProfilePhotoFile(file.type, file.size, fileBytes)) {
    redirect("/v2/archer/identite?erreur=photo");
  }

  const extension = file.type === "image/jpeg" ? "jpg" : file.type === "image/png" ? "png" : "webp";
  const path = `${account.id}/${createUuid()}.${extension}`;
  const supabase = await createClient();
  const { data: currentProfile } = await supabase.rpc("get_my_archer_profile");
  const oldPath = currentProfile && typeof currentProfile === "object" && !Array.isArray(currentProfile) &&
    typeof (currentProfile as Record<string, unknown>).profile_photo_path === "string"
    ? (currentProfile as Record<string, string>).profile_photo_path : null;

  const { error: uploadError } = await supabase.storage.from("archer-profile-photos").upload(path, file, {
    contentType: file.type,
    cacheControl: "3600",
    upsert: false,
  });
  if (uploadError) redirect("/v2/archer/identite?erreur=photo");

  const { error: saveError } = await supabase.rpc("save_my_archer_profile_photo", { p_photo_path: path });
  if (saveError) {
    await supabase.storage.from("archer-profile-photos").remove([path]);
    redirect("/v2/archer/identite?erreur=photo");
  }

  if (oldPath && oldPath !== path && oldPath.startsWith(account.id + "/")) {
    await supabase.storage.from("archer-profile-photos").remove([oldPath]);
  }
  redirect("/v2/archer/identite?photo=1");
}

export async function deleteArcherProfilePhotoAction(): Promise<void> {
  const account = await requireCurrentAccount();
  const supabase = await createClient();
  const { data: currentProfile } = await supabase.rpc("get_my_archer_profile");
  const oldPath = currentProfile && typeof currentProfile === "object" && !Array.isArray(currentProfile) &&
    typeof (currentProfile as Record<string, unknown>).profile_photo_path === "string"
    ? (currentProfile as Record<string, string>).profile_photo_path : null;

  const { error } = await supabase.rpc("clear_my_archer_profile_photo");
  if (error) redirect("/v2/archer/identite?erreur=photo");
  if (oldPath && oldPath.startsWith(account.id + "/")) {
    const { error: removeError } = await supabase.storage.from("archer-profile-photos").remove([oldPath]);
    if (removeError) redirect("/v2/archer/identite?erreur=suppression_photo");
  }
  redirect("/v2/archer/identite?photo_supprime=1");
}

export async function saveArcherProfileAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const firstName = String(formData.get("first_name") ?? "");
  const lastName = String(formData.get("last_name") ?? "");
  const city = String(formData.get("city") ?? "");
  const department = String(formData.get("department") ?? "");
  const country = String(formData.get("country") ?? "France");
  const birthDateValue = String(formData.get("date_of_birth") ?? "").trim();
  const birthDate = birthDateValue || null;
  if (birthDate && (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate) || birthDate > new Date().toISOString().slice(0, 10))) {
    redirect("/v2/archer/identite?erreur=profil");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_my_archer_profile", {
    p_first_name: firstName,
    p_last_name: lastName,
    p_city: city || null,
    p_department: department || null,
    p_country: country,
    p_date_of_birth: birthDate,
  });
  if (error) redirect("/v2/archer/identite?erreur=profil");
  redirect("/v2/archer/identite?enregistre=1");
}


export async function saveArcherVisibilityAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const fields = ["first_name", "last_name", "city", "department", "country", "birth_date", "profile_photo", "license_numbers"] as const;
  const preferences: Record<string, string[]> = {};
  for (const field of fields) {
    const allowed = ["public", "other_archers"];
    const selected = formData.getAll("visibility_" + field)
      .filter((value): value is string => typeof value === "string" && allowed.includes(value));
    preferences[field] = [...new Set(selected)];
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_my_archer_profile_visibility", {
    p_preferences: preferences,
  });
  if (error) redirect("/v2/archer/identite?erreur=visibilite");
  redirect("/v2/archer/identite?visibilite=1");
}
