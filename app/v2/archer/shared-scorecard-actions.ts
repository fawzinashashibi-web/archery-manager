"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function deleteSharedArcherActivityScorecardCopyAction(data: FormData): Promise<void> {
  await requireCurrentAccount();
  const copyId = String(data.get("copy_id") ?? "");
  if (!UUID.test(copyId)) redirect("/v2/archer/activites/entrainements/partagees?erreur=suppression");
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_archer_activity_scorecard_copy", { p_copy_id: copyId });
  if (error) redirect("/v2/archer/activites/entrainements/partagees?erreur=suppression");
  revalidatePath("/v2/archer/activites/entrainements/partagees");
  redirect("/v2/archer/activites/entrainements/partagees?supprime=1");
}
