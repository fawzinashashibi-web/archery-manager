"use server";
import {redirect} from "next/navigation";
import {revalidatePath} from "next/cache";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {addMyArcherTrainingParticipantByEmail,addMyArcherTrainingParticipantByAccount,addMyArcherTrainingVisitor,removeMyArcherTrainingParticipant,updateMyArcherTrainingParticipantStatus} from "@/lib/v2/archer/training-participant-service";
import {saveMyArcherTrainingParticipantArrow} from "@/lib/v2/archer/training-participant-arrow-service";
import {saveMyArcherTrainingParticipantScorecardEquipment,validateMyArcherTrainingParticipantScorecardTargetCount} from "@/lib/v2/archer/training-participant-scorecard-service";
function field(data:FormData,key:string):string{return String(data.get(key)??"").trim();}
function back(sessionId:string,status:string):never{redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/participants?${status}`);}
export async function addArcherTrainingParticipantAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),email=field(data,"email");
 if(!sessionId)redirect("/v2/archer/activites/entrainements/journal?erreur=participant");
 try{await addMyArcherTrainingParticipantByEmail(await createClient(),{sessionId,email});}
 catch{back(sessionId,"erreur=archer");}
 back(sessionId,"archer_ajoute=1");
}

export async function addArcherTrainingParticipantByAccountAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),archerAccountId=field(data,"archer_account_id");
 if(!sessionId||!archerAccountId)redirect("/v2/archer/activites/entrainements/journal?erreur=participant");
 try{await addMyArcherTrainingParticipantByAccount(await createClient(),{sessionId,archerAccountId});}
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

export async function saveArcherTrainingParticipantArrowAction(data:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=field(data,"session_id"),scorecardId=field(data,"scorecard_id"),targetId=field(data,"target_id");
 const targetNumber=Number(field(data,"target_number")),targetComponentId=field(data,"target_component_id");
 const targetPositionId=field(data,"target_position_id"),shotNumber=Number(field(data,"shot_number"));
 const mark=field(data,"mark"),legacyResult=field(data,"result"),zoneRaw=field(data,"hit_zone");
 let result:"hit"|"miss",hitZoneId:string|undefined,zoneCode:string|undefined,markIsSpot=false;
 if(mark==="miss"||legacyResult==="miss"){result="miss";}
 else if(mark.startsWith("hit|")){
  const parts=mark.split("|");result="hit";hitZoneId=parts[1];zoneCode=parts[2];markIsSpot=parts[3]==="spot";
 }else if(legacyResult==="hit"){
  const [zoneId,code]=zoneRaw.split("|");result="hit";hitZoneId=zoneId;zoneCode=code;
 }else redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?erreur=enregistrement`);
 const animalRound=field(data,"animal_round")==="true";
 const isSpot=markIsSpot||field(data,"is_spot")==="true";
 if(!sessionId||!scorecardId)redirect("/v2/archer/activites/entrainements/journal?erreur=feuille");
 try{
  const client=await createClient();
  if(animalRound){
   let sequence:unknown;
   try{sequence=JSON.parse(field(data,"animal_sequence"));}catch{throw new Error("Invalid Animal Round sequence");}
   if(!Array.isArray(sequence)||sequence.length<1||sequence.length>3)throw new Error("Invalid Animal Round sequence");
   let selectedFound=false;
   const marks=sequence.map((item)=>{
    if(!item||typeof item!=="object")throw new Error("Invalid Animal Round lane");
    const lane=item as Record<string,unknown>;
    const laneTargetId=String(lane.target_id??"");
    const laneComponentId=lane.target_component_id===null?null:String(lane.target_component_id??"");
    const lanePositionId=lane.target_position_id===null?null:String(lane.target_position_id??"");
    const laneShotNumber=Number(lane.shot_number);
    if(!laneTargetId||!Number.isInteger(laneShotNumber)||laneShotNumber<1||laneShotNumber>20)throw new Error("Invalid Animal Round arrow");
    const selected=laneTargetId===targetId&&(laneComponentId??"")===(targetComponentId||"")&&(lanePositionId??"")===(targetPositionId||"")&&laneShotNumber===shotNumber;
    if(selected)selectedFound=true;
    return{
     target_number:targetNumber,target_id:laneTargetId,target_component_id:laneComponentId,
     target_position_id:lanePositionId,shot_number:laneShotNumber,
     result:selected?result:"miss",hit_zone_id:selected&&result==="hit"?hitZoneId:null,
     zone_code:selected&&result==="hit"?zoneCode:null,is_spot:selected&&result==="hit"&&isSpot,
    };
   });
   if(!selectedFound)throw new Error("Selected arrow is not part of the Animal Round sequence");
   const saved=await client.rpc("save_my_archer_training_animal_round_sequence",{p_scorecard_id:scorecardId,p_marks:marks});
   if(saved.error)throw new Error(saved.error.message);
   const trimmed=await client.rpc("trim_my_archer_training_animal_round_sequence",{p_scorecard_id:scorecardId,p_target_id:targetId,p_marks:marks});
   if(trimmed.error)throw new Error(trimmed.error.message);
  }else{
   await saveMyArcherTrainingParticipantArrow(client,{
    scorecardId,targetNumber,targetId,targetComponentId:targetComponentId||undefined,
    targetPositionId:targetPositionId||undefined,shotNumber,result,
    hitZoneId:result==="hit"?hitZoneId:undefined,zoneCode:result==="hit"?zoneCode:undefined,
    isSpot:result==="hit"&&isSpot,
   });
  }
 }catch(reason){console.error("[archer-training-scorecard-impact-save]", reason);redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?erreur=enregistrement`);}
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?enregistre=1`);
}

export async function validateArcherTrainingParticipantTargetAction(data:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=field(data,"session_id"),scorecardId=field(data,"scorecard_id");
 const targetId=field(data,"target_id"),targetNumber=Number(field(data,"target_number"));
 if(!sessionId||!scorecardId||!targetId||!Number.isInteger(targetNumber)||targetNumber<1){
  redirect(`/v2/archer/activites/entrainements/journal?erreur=feuille`);
 }
 const result=await (await createClient()).rpc("set_my_archer_training_participant_target_validated",{
  p_scorecard_id:scorecardId,p_target_id:targetId,p_target_number:targetNumber,p_validated:true,
 });
 if(result.error)redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?erreur=validation-cible`);
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?cible_validee=1`);
}

export async function updateArcherTrainingParticipantStatusAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),participantId=field(data,"participant_id"),status=field(data,"status");
 if(!sessionId)redirect("/v2/archer/activites/entrainements/journal?erreur=participant");
 if(!["present","withdrawn","completed"].includes(status))back(sessionId,"erreur=statut");
 try{await updateMyArcherTrainingParticipantStatus(await createClient(),{participantId,status:status as "present"|"withdrawn"|"completed"});}
 catch{back(sessionId,"erreur=statut");}
 back(sessionId,"statut_enregistre=1");
}

export async function validateArcherTrainingParticipantTargetCountAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),scorecardId=field(data,"scorecard_id"),targetCount=Number(field(data,"target_count"));
 if(!sessionId||!scorecardId)redirect("/v2/archer/activites/entrainements/journal?erreur=feuille");
 try{await validateMyArcherTrainingParticipantScorecardTargetCount(await createClient(),{scorecardId,targetCount});}
 catch{redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?erreur=validation`);}
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?nombre_valide=1`);
}

export async function saveArcherTrainingParticipantScorecardEquipmentAction(data:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=field(data,"session_id"),scorecardId=field(data,"scorecard_id");
 const bowRaw=field(data,"bow_type"),sightRaw=field(data,"sight_used");
 const allowed=["","compound","recurve","longbow","historical_bow"];
 if(!sessionId||!scorecardId||!allowed.includes(bowRaw)||!["","true","false"].includes(sightRaw)){
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?erreur=equipement`);
 }
 try{
  await saveMyArcherTrainingParticipantScorecardEquipment(await createClient(),{
   scorecardId,
   bowType:bowRaw===""?null:bowRaw as "compound"|"recurve"|"longbow"|"historical_bow",
   sightUsed:sightRaw===""?null:sightRaw==="true",
  });
 }catch{
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?erreur=equipement`);
 }
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles/${encodeURIComponent(scorecardId)}?equipement_enregistre=1`);
}

export async function createMissingArcherTrainingScorecardsAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),courseId=field(data,"course_id");
 if(!sessionId)redirect("/v2/archer/activites/entrainements/journal?erreur=feuille");
 const result=await (await createClient()).rpc("create_my_archer_training_missing_scorecards",{p_session_id:sessionId,p_course_id:courseId||null});
 if(result.error)redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles-de-marque?erreur=creation`);
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles-de-marque?fiches_creees=${Number(result.data)||0}`);
}

export async function validateArcherTrainingPendingScorecardsAction(data:FormData):Promise<void>{
 await requireCurrentAccount();const sessionId=field(data,"session_id"),courseId=field(data,"course_id");
 if(!sessionId)redirect("/v2/archer/activites/entrainements/journal?erreur=feuille");
 const result=await (await createClient()).rpc("validate_my_archer_training_pending_scorecards",{p_session_id:sessionId,p_course_id:courseId||null});
 if(result.error)redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles-de-marque?erreur=validation`);
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles-de-marque?fiches_validees=${Number(result.data)||0}`);
}

export async function offerArcherTrainingParticipantScorecardAction(data:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=field(data,"session_id"),scorecardId=field(data,"scorecard_id");
 if(!sessionId||!scorecardId)redirect("/v2/archer/activites/entrainements/journal?erreur=partage");
 const result=await (await createClient()).rpc("offer_my_archer_training_participant_scorecard",{p_scorecard_id:scorecardId});
 if(result.error)redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles-de-marque?erreur=partage`);
 revalidatePath(`/v2/archer/seances/${sessionId}/feuilles-de-marque`);
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuilles-de-marque?partage=1`);
}
