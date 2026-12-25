"use server";

import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export async function updatePassword(formData: FormData): Promise<void> {
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("password_confirmation") ?? "");

  if (!password || password !== confirmation) {
    redirect("/v2/nouveau-mot-de-passe?erreur=formulaire");
  }

  const supabase = await createClient();
  const { data, error: claimsError } = await supabase.auth.getClaims();

  if (claimsError || !data || typeof data.claims?.sub !== "string") {
    redirect("/v2/nouveau-mot-de-passe?erreur=session");
  }

  const { error } = await supabase.auth.updateUser({ password });

  if (error) {
    redirect("/v2/nouveau-mot-de-passe?erreur=modification");
  }

  redirect("/v2/connexion?confirmation=motdepasse");
}
