"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const notificationId = String(formData.get("notification_id") ?? "");
  if (!UUID_PATTERN.test(notificationId)) redirect("/v2/notifications?erreur=lecture");

  const supabase = await createClient();
  const { error } = await supabase.rpc("mark_my_notification_read", {
    p_notification_id: notificationId,
  });
  if (error) redirect("/v2/notifications?erreur=lecture");

  revalidatePath("/v2/notifications");
  redirect("/v2/notifications?lu=1");
}

export async function acceptTrainingScorecardShareAction(formData:FormData):Promise<void>{
  await requireCurrentAccount();
  const offerId=String(formData.get("offer_id")??"");
  if(!UUID_PATTERN.test(offerId))redirect("/v2/notifications?erreur=partage");
  const supabase=await createClient();
  const {data,error}=await supabase.rpc("accept_my_archer_training_scorecard_share_offer",{p_offer_id:offerId});
  if(error||typeof data!=="string"||!UUID_PATTERN.test(data))redirect("/v2/notifications?erreur=partage");
  revalidatePath("/v2/archer/activites/entrainements/partagees");
  redirect(`/v2/archer/activites/entrainements/partagees/${data}?copie=1`);
}

export async function declineTrainingScorecardShareAction(formData:FormData):Promise<void>{
  await requireCurrentAccount();
  const offerId=String(formData.get("offer_id")??"");
  if(!UUID_PATTERN.test(offerId))redirect("/v2/notifications?erreur=partage");
  const supabase=await createClient();
  const {error}=await supabase.rpc("decline_my_archer_training_scorecard_share_offer",{p_offer_id:offerId});
  if(error)redirect("/v2/notifications?erreur=partage");
  revalidatePath("/v2/notifications");
  redirect("/v2/notifications?partage_refuse=1");
}
