"use server";
import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteMyArcherEquipmentItem, saveMyArcherEquipmentItem } from "@/lib/v2/archer/equipment-service";
function value(formData: FormData, key: string): string { return String(formData.get(key) ?? "").trim(); }
export async function saveArcherEquipmentAction(formData: FormData): Promise<void> {
 await requireCurrentAccount();
 const itemType = value(formData,"item_type");
 const itemId = value(formData,"item_id");
 const label = value(formData,"label");
 const brand = value(formData,"brand");
 const model = value(formData,"model");
 const notes = value(formData,"notes");
 if ((itemType !== "bow" && itemType !== "arrow_set" && itemType !== "accessory") || !label || label.length > 120 ||
   brand.length > 100 || model.length > 100 || notes.length > 2000) redirect("/v2/archer/materiel?erreur=equipement");
 const supabase = await createClient();
 try {
  await saveMyArcherEquipmentItem(supabase,{itemType,label,details:{brand,model,notes},...(itemId ? {itemId} : {})});
 } catch { redirect("/v2/archer/materiel?erreur=equipement"); }
 redirect("/v2/archer/materiel?equipement=1");
}
export async function deleteArcherEquipmentAction(formData: FormData): Promise<void> {
 await requireCurrentAccount();
 const itemId=value(formData,"item_id");
 const supabase=await createClient();
 try { await deleteMyArcherEquipmentItem(supabase,itemId); }
 catch { redirect("/v2/archer/materiel?erreur=equipement"); }
 redirect("/v2/archer/materiel?supprime=1");
}
