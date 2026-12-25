"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

function getSiteOrigin(requestOrigin: string | null): string {
  const configuredOrigin = process.env.NEXT_PUBLIC_SITE_URL;
  const candidate = configuredOrigin || requestOrigin;

  if (!candidate) {
    throw new Error("Set NEXT_PUBLIC_SITE_URL before enabling email registration.");
  }

  const parsed = new URL(candidate);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("NEXT_PUBLIC_SITE_URL must use HTTP or HTTPS.");
  }

  return parsed.origin;
}

export async function signUp(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("password_confirmation") ?? "");

  if (!email || !password || password !== confirmation) {
    redirect("/v2/inscription?erreur=formulaire");
  }

  const origin = getSiteOrigin((await headers()).get("origin"));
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
