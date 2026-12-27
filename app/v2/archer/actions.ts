"use server";

import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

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
    redirect("/v2/archer?erreur=profil");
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
  if (error) redirect("/v2/archer?erreur=profil");
  redirect("/v2/archer?enregistre=1");
}


export async function saveArcherVisibilityAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const fields = ["first_name", "last_name", "city", "department", "country", "contact_email"] as const;
  const preferences: Record<string, string[]> = {};
  for (const field of fields) {
    const allowed = field === "contact_email"
      ? ["public", "other_archers", "affiliated_organization"]
      : ["public", "other_archers"];
    const selected = formData.getAll("visibility_" + field)
      .filter((value): value is string => typeof value === "string" && allowed.includes(value));
    preferences[field] = [...new Set(selected)];
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_my_archer_profile_visibility", {
    p_preferences: preferences,
  });
  if (error) redirect("/v2/archer?erreur=visibilite");
  redirect("/v2/archer?visibilite=1");
}
