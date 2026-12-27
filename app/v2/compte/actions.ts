"use server";

import { redirect } from "next/navigation";
import { getCurrentAccount, requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/v2");
}

export async function requestAccountClosure(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  if (formData.get("closure_policy_acknowledged") !== "yes") {
    redirect("/v2/compte/fermeture?error=acknowledgement");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_account_closure", {
    p_policy_acknowledged: true,
  });
  if (error) {
    redirect(error.code === "22023"
      ? "/v2/compte/fermeture?error=not-eligible"
      : "/v2/compte/fermeture?error=failed");
  }
  redirect("/v2/compte/fermeture?requested=1");
}

export async function cancelAccountClosure(): Promise<void> {
  await requireCurrentAccount();
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_account_closure_request");
  if (error) redirect("/v2/compte/fermeture?error=cancel-failed");
  redirect("/v2/compte/fermeture?cancelled=1");
}

export async function markNotificationRead(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const notificationId = formData.get("notificationId");
  if (typeof notificationId !== "string") {
    redirect("/v2/compte/fermeture?error=notification");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_my_notification_read", {
    p_notification_id: notificationId,
  });
  if (error) redirect("/v2/compte/fermeture?error=notification");
  redirect("/v2/compte/fermeture");
}

export async function requestAccountReactivation(): Promise<void> {
  const account = await getCurrentAccount();
  if (!account || account.status !== "suspended") {
    redirect("/v2/compte");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("request_account_reactivation");
  if (error) redirect("/v2/compte/veille?error=reactivation");
  redirect("/v2/compte?reactivated=1");
}
