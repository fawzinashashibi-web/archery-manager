"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  openOrganizationBoardChangeCycle,
  submitOrganizationBoardChangeReport,
  type BoardChangeReporterRole,
} from "@/lib/v2/organizations/board-change-service";
import { validateStatutoryBoardComposition } from "@/lib/v2/organizations/statutory-board";

function returnTo(id: string, result: string): never {
  redirect(`/v2/organisations/${encodeURIComponent(id)}/changement-bureau?${result}`);
}

export async function openBoardChangeCycleAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  try {
    await openOrganizationBoardChangeCycle(await createClient(), organizationId);
  } catch {
    returnTo(organizationId, "erreur=ouverture");
  }
  revalidatePath(`/v2/organisations/${organizationId}/changement-bureau`);
  returnTo(organizationId, "ouvert=1");
}

export async function submitBoardChangeReportAction(formData: FormData): Promise<void> {
  const organizationId = String(formData.get("organization_id") ?? "");
  try {
    const cycleId = String(formData.get("cycle_id") ?? "");
    const reporterRole = String(formData.get("reporter_role") ?? "") as BoardChangeReporterRole;
    const newPresidentAccountId = String(formData.get("new_president_account_id") ?? "");
    const composition: unknown = JSON.parse(String(formData.get("composition") ?? ""));
    validateStatutoryBoardComposition(composition);
    await submitOrganizationBoardChangeReport(await createClient(), {
      cycleId,
      reporterRole,
      newPresidentAccountId,
      boardComposition: composition,
    });
  } catch {
    returnTo(organizationId, "erreur=declaration");
  }
  revalidatePath(`/v2/organisations/${organizationId}/changement-bureau`);
  revalidatePath("/v2/organisations");
  returnTo(organizationId, "envoye=1");
}
