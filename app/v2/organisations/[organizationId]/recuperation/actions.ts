"use server";

import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export async function submitGovernanceRecoveryConfirmation(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const organizationId = formData.get("organizationId");
  const caseId = formData.get("caseId");
  const statutoryCapacity = formData.get("statutoryCapacity");
  const sourceReference = formData.get("sourceReference");
  const statutoryAttestation = formData.get("statutoryAttestation");

  if (
    typeof organizationId !== "string" ||
    typeof caseId !== "string" ||
    typeof statutoryCapacity !== "string" ||
    typeof sourceReference !== "string" ||
    statutoryAttestation !== "on" ||
    statutoryCapacity.trim().length < 2 ||
    sourceReference.trim().length < 3
  ) {
    redirect("/v2/organisations?error=recovery-confirmation");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_organization_governance_recovery_confirmation", {
    p_case_id: caseId,
    p_statutory_capacity: statutoryCapacity,
    p_source_reference: sourceReference,
    p_statutory_attestation: true,
  });

  if (error) {
    redirect(`/v2/organisations/${organizationId}/recuperation?error=confirmation`);
  }
  redirect(`/v2/organisations/${organizationId}/recuperation?submitted=1`);
}
