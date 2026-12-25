"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseSiteOrigin } from "@/lib/supabase/site-url";

export async function signUp(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("password_confirmation") ?? "");

  if (!email || !password || password !== confirmation) {
    redirect("/v2/inscription?erreur=formulaire");
  }

  const origin = getSupabaseSiteOrigin((await headers()).get("origin"));
  const emailRedirectTo = new URL(
    "/auth/callback?next=%2Fv2%2Fcompte",
    origin,
  ).toString();

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo },
  });

  if (error) {
    // Keep provider errors generic; never reveal account-existence information.
    redirect("/v2/inscription?erreur=inscription");
  }

  redirect("/v2/inscription?confirmation=envoyee");
}
