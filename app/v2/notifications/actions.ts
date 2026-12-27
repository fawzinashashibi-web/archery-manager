"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function markNotificationReadAction(formData: FormData): Promise<void> {
  const notificationId = String(formData.get("notification_id") ?? "");
  if (!UUID_PATTERN.test(notificationId)) return;
  const supabase = await createClient();
  await supabase.rpc("mark_my_notification_read", { p_notification_id: notificationId });
  revalidatePath("/v2/notifications");
}
