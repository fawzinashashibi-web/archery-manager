"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseSiteOrigin } from "@/lib/supabase/site-url";
import { verifySignupChallenge } from "@/lib/security/turnstile";

function safeNextPath(value: string): string {
  return value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")
    ? value
    : "/v2/compte";
}

export async function signUp(formData: FormData): Promise<void> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("password_confirmation") ?? "");
  const closurePolicyAcknowledged = formData.get("closure_policy_acknowledged") === "yes";
  const turnstileToken = String(formData.get("turnstile_token") ?? "");
  const nextPath = safeNextPath(String(formData.get("next") ?? ""));

  if (!closurePolicyAcknowledged) redirect("/v2/inscription?erreur=politique");

  if (!email || !password || password !== confirmation) {
    redirect("/v2/inscription?erreur=formulaire");
  }

  if (!(await verifySignupChallenge(turnstileToken))) {
    redirect("/v2/inscription?erreur=verification");
  }

  const origin = getSupabaseSiteOrigin((await headers()).get("origin"));
  const emailRedirectTo = new URL(
    `/auth/callback?next=${encodeURIComponent(nextPath)}`,
    origin,
  ).toString();

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo,
      data: { account_closure_policy_version: "v1-2026-12-27" },
    },
  });

  if (error) {
    // Keep provider errors generic; never reveal account-existence information.
    redirect("/v2/inscription?erreur=inscription");
  }

  redirect("/v2/inscription?confirmation=envoyee");
}
