"use server";
import {redirect} from "next/navigation";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {deleteMyArcherTrainingSession,saveMyArcherTrainingResult,saveMyArcherTrainingSession} from "@/lib/v2/archer/training-service";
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

export async function saveArcherTrainingResultAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),scoreRaw=value(formData,"score_total");
 const spotRaw=value(formData,"spot_count"),targetsRaw=value(formData,"targets_shot"),arrowsRaw=value(formData,"arrows_shot");
 const score=scoreRaw===""?null:Number(scoreRaw),spots=spotRaw===""?null:Number(spotRaw);
 const targets=targetsRaw===""?null:Number(targetsRaw),arrows=arrowsRaw===""?null:Number(arrowsRaw);
 const valid=(n:number|null)=>n===null||Number.isInteger(n);
 if(!sessionId||!valid(score)||!valid(spots)||!valid(targets)||!valid(arrows)||
  (score!==null&&(score<0||score>100000))||(spots!==null&&(spots<0||spots>10000))||
  (targets!==null&&(targets<1||targets>1000))||(arrows!==null&&(arrows<1||arrows>10000))||
  (spots!==null&&arrows!==null&&spots>arrows)||(score===null&&(spots!==null||targets!==null||arrows!==null))){
  redirect("/v2/archer?erreur=resultat");
 }
 const supabase=await createClient();
 try{await saveMyArcherTrainingResult(supabase,{sessionId,scoreTotal:score,spotCount:spots,targetsShot:targets,arrowsShot:arrows});}
 catch{redirect("/v2/archer?erreur=resultat");}
 redirect("/v2/archer?resultat=1");
}
