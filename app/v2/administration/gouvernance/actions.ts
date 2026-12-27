"use server";

import { redirect } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

export async function resolveGovernanceRecoveryCase(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const caseId = formData.get("caseId");
  const successorAccountId = formData.get("successorAccountId");
  const successorResponsibilityCode = formData.get("successorResponsibilityCode");
  const successorStatutoryCapacity = formData.get("successorStatutoryCapacity");
  const resolutionReference = formData.get("resolutionReference");
  const secondManagerAccountId = formData.get("secondManagerAccountId");
  const secondManagerResponsibilityCode = formData.get("secondManagerResponsibilityCode");
  const documentsVerified = formData.get("documentsVerified");

  if (
    typeof caseId !== "string" ||
    typeof successorAccountId !== "string" ||
    typeof successorResponsibilityCode !== "string" ||
    typeof successorStatutoryCapacity !== "string" ||
    typeof resolutionReference !== "string" ||
    documentsVerified !== "on"
  ) {
    redirect("/v2/administration/gouvernance?error=invalid");
  }

  const supabase = await createClient();
  const { error } = await supabase.rpc("resolve_organization_governance_recovery_case", {
    p_case_id: caseId,
    p_successor_account_id: successorAccountId,
    p_successor_responsibility_code: successorResponsibilityCode,
    p_successor_statutory_capacity: successorStatutoryCapacity,
    p_resolution_reference: resolutionReference,
    p_second_manager_account_id: typeof secondManagerAccountId === "string" && secondManagerAccountId.trim() ? secondManagerAccountId : null,
    p_second_manager_responsibility_code: typeof secondManagerResponsibilityCode === "string" && secondManagerResponsibilityCode ? secondManagerResponsibilityCode : null,
    p_documents_verified: true,
  });

  if (error) redirect("/v2/administration/gouvernance?error=resolution");
  redirect("/v2/administration/gouvernance?resolved=1");
}
