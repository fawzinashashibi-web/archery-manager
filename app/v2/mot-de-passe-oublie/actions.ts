"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSupabaseSiteOrigin } from "@/lib/supabase/site-url";
import { createClient } from "@/lib/supabase/server";

export async function requestPasswordReset(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();

  if (!email) {
    redirect("/v2/mot-de-passe-oublie?erreur=formulaire");
  }

  const origin = getSupabaseSiteOrigin((await headers()).get("origin"));
  const redirectTo = new URL(
    "/auth/callback?next=%2Fv2%2Fnouveau-mot-de-passe",
    origin,
  ).toString();

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });

  if (error) {
    redirect("/v2/mot-de-passe-oublie?erreur=envoi");
  }

  redirect("/v2/mot-de-passe-oublie?confirmation=envoyee");
}
