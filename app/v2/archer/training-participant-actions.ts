"use server";
import {redirect} from "next/navigation";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {addMyArcherTrainingParticipantByEmail,addMyArcherTrainingVisitor,removeMyArcherTrainingParticipant} from "@/lib/v2/archer/training-participant-service";
function field(data:FormData,key:string):string{return String(data.get(key)??"").trim();}
function back(sessionId:string,status:string):never{redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/participants?${status}`);}
export async function addArcherTrainingParticipantAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),email=field(data,"email");
 if(!sessionId)redirect("/v2/archer/activites/entrainements/journal?erreur=participant");
 try{await addMyArcherTrainingParticipantByEmail(await createClient(),{sessionId,email});}
 catch{back(sessionId,"erreur=archer");}
 back(sessionId,"archer_ajoute=1");
}
export async function addArcherTrainingVisitorAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),firstName=field(data,"first_name"),lastName=field(data,"last_name");
 if(!sessionId)redirect("/v2/archer/activites/entrainements/journal?erreur=participant");
 try{await addMyArcherTrainingVisitor(await createClient(),{sessionId,firstName,lastName});}
 catch{back(sessionId,"erreur=visiteur");}
 back(sessionId,"visiteur_ajoute=1");
}
export async function removeArcherTrainingParticipantAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),participantId=field(data,"participant_id");
 if(!sessionId)redirect("/v2/archer/activites/entrainements/journal?erreur=participant");
 try{await removeMyArcherTrainingParticipant(await createClient(),participantId);}
 catch{back(sessionId,"erreur=suppression");}
 back(sessionId,"supprime=1");
}
