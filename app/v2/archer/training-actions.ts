"use server";
import {redirect} from "next/navigation";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {deleteMyArcherTrainingSession,saveMyArcherTrainingSession} from "@/lib/v2/archer/training-service";
function value(formData:FormData,key:string):string{return String(formData.get(key)??"").trim();}
export async function saveArcherTrainingSessionAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),trainingDate=value(formData,"training_date"),title=value(formData,"title");
 const location=value(formData,"location"),durationRaw=value(formData,"duration_minutes"),notes=value(formData,"notes");
 const duration=durationRaw===""?null:Number(durationRaw);
 if(!trainingDate||!title||(duration!==null&&(!Number.isInteger(duration)||duration<1||duration>1440))||
  location.length>240||notes.length>4000)redirect("/v2/archer?erreur=entrainement");
 const supabase=await createClient();
 try{
  await saveMyArcherTrainingSession(supabase,{...(sessionId?{sessionId}:{}),trainingDate,title,location,durationMinutes:duration,notes});
 }catch{redirect("/v2/archer?erreur=entrainement");}
 redirect("/v2/archer?entrainement=1");
}
export async function deleteArcherTrainingSessionAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),supabase=await createClient();
 try{await deleteMyArcherTrainingSession(supabase,sessionId);}
 catch{redirect("/v2/archer?erreur=entrainement");}
 redirect("/v2/archer?entrainement_supprime=1");
}
