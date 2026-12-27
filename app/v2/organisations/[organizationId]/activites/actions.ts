"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import {
  cancelOrganizationActivity,
  createOrganizationActivity,
  updateOrganizationActivity,
  type OrganizationActivityType,
} from "@/lib/v2/organizations/activity-service";
function field(data: FormData, key: string): string { return String(data.get(key) ?? "").trim(); }
function back(organizationId: string, status: string): never {
  redirect(`/v2/organisations/${encodeURIComponent(organizationId)}/activites?${status}`);
}
export async function createOrganizationActivityAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const organizationId=field(formData,"organization_id");
  const activityType=field(formData,"activity_type");
  const title=field(formData,"title");
  const description=field(formData,"description");
  const location=field(formData,"location");
  const startsAt=field(formData,"starts_at");
  const endsAt=field(formData,"ends_at");
  try {
    const supabase=await createClient();
    await createOrganizationActivity(supabase,{
      organizationId,
      activityType:activityType as OrganizationActivityType,
      title,description,location,startsAt,endsAt,
    });
  } catch { back(organizationId,"erreur=creation"); }
  revalidatePath(`/v2/organisations/${organizationId}/activites`);
  revalidatePath(`/v2/organisations/${organizationId}`);
  back(organizationId,"cree=1");
}
export async function cancelOrganizationActivityAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const organizationId=field(formData,"organization_id");
  const activityId=field(formData,"activity_id");
  const reason=field(formData,"reason");
  try {
    const supabase=await createClient();
    await cancelOrganizationActivity(supabase,{organizationId,activityId,reason});
  } catch { back(organizationId,"erreur=annulation"); }
  revalidatePath(`/v2/organisations/${organizationId}/activites`);
  back(organizationId,"annule=1");
}

export async function updateOrganizationActivityAction(formData: FormData): Promise<void> {
  await requireCurrentAccount();
  const organizationId=field(formData,"organization_id");
  const activityId=field(formData,"activity_id");
  try {
    const supabase=await createClient();
    await updateOrganizationActivity(supabase,{
      organizationId,activityId,
      activityType:field(formData,"activity_type") as OrganizationActivityType,
      title:field(formData,"title"),description:field(formData,"description"),
      location:field(formData,"location"),startsAt:field(formData,"starts_at"),endsAt:field(formData,"ends_at"),
    });
  } catch { back(organizationId,"erreur=modification"); }
  revalidatePath(`/v2/organisations/${organizationId}/activites`);
  revalidatePath(`/v2/organisations/${organizationId}`);
  back(organizationId,"modifie=1");
}
