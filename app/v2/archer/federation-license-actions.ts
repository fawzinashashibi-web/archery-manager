"use server";

import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export async function saveArcherFederationLicenseAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const licenseId = String(formData.get("license_id") ?? "").trim() || null;
  const federationName = String(formData.get("federation_name") ?? "").trim();
  const licenseNumber = String(formData.get("license_number") ?? "").trim();
  const season = String(formData.get("season") ?? "").trim() || null;
  const status = String(formData.get("status") ?? "active");
  if (federationName.length < 2 || federationName.length > 160 ||
    licenseNumber.length < 1 || licenseNumber.length > 100 ||
    (season !== null && season.length > 40) ||
    !["active", "inactive", "expired"].includes(status)) {
    redirect("/v2/archer/affiliations?erreur=licence");
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("save_my_archer_federation_license", {
    p_license_id: licenseId,
    p_federation_name: federationName,
    p_license_number: licenseNumber,
    p_season: season,
    p_status: status,
  });
  if (error) redirect("/v2/archer/affiliations?erreur=licence");
  redirect("/v2/archer/affiliations?licence=1");
}

export async function deleteArcherFederationLicenseAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const licenseId = String(formData.get("license_id") ?? "");
  const supabase = await createClient();
  const { error } = await supabase.rpc("delete_my_archer_federation_license", {
    p_license_id: licenseId,
  });
  if (error) redirect("/v2/archer/affiliations?erreur=licence");
  redirect("/v2/archer/affiliations?licence_supprime=1");
}
