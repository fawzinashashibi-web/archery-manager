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

  const supabase = await createClient();
  const { error } = await supabase.rpc("save_my_archer_profile", {
    p_first_name: firstName,
    p_last_name: lastName,
    p_city: city || null,
    p_department: department || null,
    p_country: country,
  });

  if (error) {
    redirect("/v2/archer?erreur=profil");
  }

  redirect("/v2/archer?enregistre=1");
}
