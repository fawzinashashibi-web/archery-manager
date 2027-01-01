"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { saveMembershipOffer } from "@/lib/v2/organizations/membership-offer-service";

export async function saveMembershipOfferAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  const offerId = String(formData.get("offer_id") ?? "") || null;
  try {
    const supabase = await createClient();
    const amount = String(formData.get("amount_euros") ?? "").trim().replace(",", ".");
    if (!/^(?:0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(amount)) throw new Error("Invalid amount");
    const amountCents = Math.round(Number(amount) * 100);
    await saveMembershipOffer(supabase, {
      organizationId,
      offerId,
      label: String(formData.get("label") ?? ""),
      description: String(formData.get("description") ?? ""),
      amountCents,
      periodLabel: String(formData.get("period_label") ?? ""),
      displayOrder: Number(formData.get("display_order") ?? 0),
      isActive: formData.get("is_active") === "on",
    });
  } catch {
    redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/offres-adhesion?erreur=enregistrement");
  }
  revalidatePath("/v2/adhesion/" + organizationId);
  revalidatePath("/v2/organisations/" + organizationId + "/offres-adhesion");
  redirect("/v2/organisations/" + encodeURIComponent(organizationId) + "/offres-adhesion?enregistre=1");
}
