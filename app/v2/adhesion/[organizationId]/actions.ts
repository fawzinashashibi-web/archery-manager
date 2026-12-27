"use server";
import {redirect} from "next/navigation";
import {createClient} from "@/lib/supabase/server";
import {submitMembershipApplication} from "@/lib/v2/organizations/membership-application-service";
export async function submitMembershipApplicationAction(formData:FormData):Promise<void>{
 const organizationId=String(formData.get("organization_id")??"");
 const selectedOfferId=String(formData.get("membership_offer_id")??"").trim()||null;
 try{
  const supabase=await createClient();
  await submitMembershipApplication(supabase,organizationId,selectedOfferId);
 }catch{
  redirect(`/v2/adhesion/${encodeURIComponent(organizationId)}?erreur=depot`);
 }
 redirect("/v2/compte/adhesions?deposee=1");
}
