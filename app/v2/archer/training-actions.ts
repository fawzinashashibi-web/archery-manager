"use server";
import {redirect} from "next/navigation";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {deleteMyArcherTrainingScorecardShot,deleteMyArcherTrainingSession,listMyArcherTrainingScorecard,saveMyArcherTrainingArrow,saveMyArcherTrainingResult,saveMyArcherTrainingScorecardShot,saveMyArcherTrainingSession,setMyArcherTrainingMode} from "@/lib/v2/archer/training-service";
import {listMyArcherTrainingCourses,saveMyArcherTrainingCourseEquipment,validateMyArcherTrainingOpenCourseTargetCount} from "@/lib/v2/archer/course-service";
import {calculateArcherTrainingScorecard,type ArcherTrainingScorecardMark} from "@/lib/v2/archer/training-scorecard-calculation";
import {ensureMyArcherTrainingSelfParticipant} from "@/lib/v2/archer/training-participant-service";
import {buildTrainingScoringLanes} from "@/lib/data/training-score-calculation";
function value(formData:FormData,key:string):string{return String(formData.get(key)??"").trim();}
export async function saveArcherTrainingSessionAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),startsAt=value(formData,"starts_at"),endsAt=value(formData,"ends_at"),title=value(formData,"title");
 const trainingDate=startsAt.slice(0,10),location=value(formData,"location"),durationRaw=value(formData,"duration_minutes"),notes=value(formData,"notes");
 const trainingMode=value(formData,"training_mode")||"individual";
 const duration=durationRaw===""?null:Number(durationRaw);
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(startsAt)||!trainingDate||!title||(endsAt!==""&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(endsAt)||endsAt<startsAt))||(duration!==null&&(!Number.isInteger(duration)||duration<1||duration>1440))||
  location.length>240||notes.length>4000||!["individual","collective"].includes(trainingMode))redirect(sessionId?"/v2/archer/activites/entrainements/journal?erreur=entrainement":"/v2/archer/activites/entrainements/creer?erreur=entrainement");
 const supabase=await createClient();
 let savedSessionId:string;
 try{
  savedSessionId=await saveMyArcherTrainingSession(supabase,{...(sessionId?{sessionId}:{}),trainingDate,startsAt,endsAt:endsAt||undefined,title,location,durationMinutes:duration,notes});
 }catch(error){
  console.error("[Archery Manager] Échec de l’enregistrement de la séance",error);
  redirect(sessionId?"/v2/archer/activites/entrainements/journal?erreur=entrainement&etape=enregistrement":"/v2/archer/activites/entrainements/creer?erreur=entrainement&etape=enregistrement");
 }
 if(trainingMode==="collective"){
  try{await setMyArcherTrainingMode(supabase,savedSessionId,"collective");}
  catch(error){
   console.error("[Archery Manager] Échec du passage en entraînement collectif",error);
   redirect(sessionId?"/v2/archer/activites/entrainements/journal?erreur=entrainement&etape=mode":"/v2/archer/activites/entrainements/creer?erreur=entrainement&etape=mode");
  }
 }else{
  try{
   await setMyArcherTrainingMode(supabase,savedSessionId,"individual");
   await ensureMyArcherTrainingSelfParticipant(supabase,savedSessionId);
  }catch(error){
   console.error("[Archery Manager] Échec de l’ajout de l’Archer créateur aux participants",error);
   redirect(`/v2/archer/seances/${encodeURIComponent(savedSessionId)}?erreur=participant`);
  }
 }
 if(sessionId)redirect(`/v2/archer/seances/${encodeURIComponent(savedSessionId)}`);
 redirect(`/v2/archer/seances/${encodeURIComponent(savedSessionId)}`);
}
export async function deleteArcherTrainingSessionAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),supabase=await createClient();
 try{await deleteMyArcherTrainingSession(supabase,sessionId);}
 catch{redirect("/v2/archer/activites/entrainements/journal?erreur=entrainement");}
 redirect("/v2/archer/activites/entrainements/journal?entrainement_supprime=1");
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
  redirect("/v2/archer/activites/entrainements/journal?erreur=resultat");
 }
 const supabase=await createClient();
 try{await saveMyArcherTrainingResult(supabase,{sessionId,scoreTotal:score,spotCount:spots,targetsShot:targets,arrowsShot:arrows});}
 catch{redirect("/v2/archer/activites/entrainements?erreur=resultat");}
 redirect("/v2/archer/activites/entrainements/journal?resultat=1");
}


async function refreshCalculatedTrainingSummary(supabase:Awaited<ReturnType<typeof createClient>>,sessionId:string):Promise<void>{
 const [courses,storedMarks]=await Promise.all([
  listMyArcherTrainingCourses(supabase,sessionId),
  listMyArcherTrainingScorecard(supabase,sessionId),
 ]);
 let scoreTotal=0,spotCount=0,targetsShot=0,arrowsShot=0;
 for(const course of courses){
  const snapshot=course.configuration_snapshot;
  const courseFormatId=snapshot.course.shootingFormatId;
  if(!courseFormatId)throw new Error("Format de tir absent de l’instantané du parcours.");
  const targetIds=new Set(snapshot.targets.map((target)=>target.target.id));
  const marks:ArcherTrainingScorecardMark[]=storedMarks
   .filter((mark)=>Boolean(mark.target_id)&&targetIds.has(mark.target_id!))
   .map((mark)=>({
    id:mark.id,targetId:mark.target_id!,targetComponentId:mark.target_component_id??undefined,
    targetPositionId:mark.target_position_id??undefined,shotNumber:mark.shot_number,
    result:mark.result,hitZoneId:mark.hit_zone_id??undefined,isSpot:mark.is_spot,createdAt:mark.created_at,
   }));
  const summary=calculateArcherTrainingScorecard({
   sessionId,snapshot,shootingFormatId:courseFormatId,
   scoringCategoryId:snapshot.course.scoringCategoryId,marks,
  });
  scoreTotal+=summary.scoreTotal;spotCount+=summary.spotCount;
  targetsShot+=summary.targetsShot;arrowsShot+=summary.arrowsShot;
 }
 await saveMyArcherTrainingResult(supabase,{
  sessionId,scoreTotal:arrowsShot===0?null:scoreTotal,
  spotCount:arrowsShot===0?null:spotCount,targetsShot:arrowsShot===0?null:targetsShot,
  arrowsShot:arrowsShot===0?null:arrowsShot,
 });
}

export async function saveArcherTrainingArrowAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),courseId=value(formData,"course_id");
 const targetId=value(formData,"target_id"),targetComponentId=value(formData,"target_component_id");
 const targetPositionId=value(formData,"target_position_id"),targetNumber=Number(value(formData,"target_number"));
 const shotNumber=Number(value(formData,"shot_number")),result=value(formData,"result");
 const hitZoneId=value(formData,"hit_zone_id");
 if(!sessionId||!courseId||!targetId||!Number.isInteger(targetNumber)||!Number.isInteger(shotNumber)||
  !["hit","miss"].includes(result))redirect("/v2/archer/activites/entrainements/journal?erreur=feuille");
 const supabase=await createClient();
 try{
  const courses=await listMyArcherTrainingCourses(supabase,sessionId);
  const course=courses.find((item)=>item.id===courseId);
  if(!course)throw new Error("Parcours introuvable.");
  const snapshot=course.configuration_snapshot;
  const target=snapshot.targets.find((item)=>item.target.id===targetId);
  if(!target||Number(target.target.number)!==targetNumber)throw new Error("Cible absente de l'instantané.");
  const format=snapshot.rulesetSnapshot?.configuration.shootingFormats?.find((item)=>item.id===snapshot.course.shootingFormatId);
  const lanes=buildTrainingScoringLanes(target,format);
  const lane=lanes.find((item)=>(item.componentId??"")===(targetComponentId||"")&&(item.positionId??"")===(targetPositionId||""));
  if(!lane||shotNumber<1||shotNumber>lane.arrowsAllowed)throw new Error("Voie ou numéro de flèche invalide.");
  const zone=result==="hit"
   ? snapshot.rulesetSnapshot?.configuration.targetZones.find((item)=>item.id===hitZoneId&&item.targetTypeId===lane.targetTypeId)
   : undefined;
  if(result==="hit"&&(!zone||!zone.id))throw new Error("Sélectionnez une zone de score valide pour cette voie.");
  await saveMyArcherTrainingArrow(supabase,{
   sessionId,targetNumber,targetId,targetComponentId:targetComponentId||undefined,
   targetPositionId:targetPositionId||undefined,shotNumber,
   result:result as "hit"|"miss"|"not_shot",
   hitZoneId:zone?.id??undefined,zoneCode:zone?.code,isSpot:Boolean(zone?.isSpot),
  });
  await refreshCalculatedTrainingSummary(supabase,sessionId);
 }catch{
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuille?courseId=${encodeURIComponent(courseId)}&erreur=enregistrement`);
 }
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuille?courseId=${encodeURIComponent(courseId)}&enregistre=1`);
}
export async function saveArcherTrainingScorecardShotAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),targetRaw=value(formData,"target_number"),shotRaw=value(formData,"shot_number");
 const result=value(formData,"result"),zone=value(formData,"zone_code"),pointsRaw=value(formData,"points");
 const targetNumber=Number(targetRaw),shotNumber=Number(shotRaw),points=pointsRaw===""?0:Number(pointsRaw);
 const isSpot=formData.get("is_spot")==="on";
 if(!sessionId||!Number.isInteger(targetNumber)||!Number.isInteger(shotNumber)||!Number.isInteger(points)||
  !["hit","miss"].includes(result)){
  redirect("/v2/archer/activites/entrainements?erreur=feuille");
 }
 const supabase=await createClient();
 try{
  await saveMyArcherTrainingScorecardShot(supabase,{sessionId,targetNumber,shotNumber,
   result:result as "hit"|"miss"|"not_shot",zoneCode:result==="hit"?(zone||null):null,
   points:result==="hit"?points:0,isSpot:result==="hit"&&isSpot});
 }catch{redirect("/v2/archer/activites/entrainements?erreur=feuille");}
 redirect("/v2/archer/activites/entrainements/journal?feuille=1");
}
export async function deleteArcherTrainingScorecardShotAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const shotId=value(formData,"shot_id"),supabase=await createClient();
 try{await deleteMyArcherTrainingScorecardShot(supabase,shotId);}
 catch{redirect("/v2/archer/activites/entrainements?erreur=feuille");}
 redirect("/v2/archer/activites/entrainements?feuille=1");
}

export async function validateIndividualOpenCourseTargetCountAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),courseId=value(formData,"course_id"),targetCount=Number(value(formData,"target_count"));
 if(!sessionId||!courseId||!Number.isInteger(targetCount)||targetCount<1||targetCount>1000)
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuille?erreur=nombre-final`);
 const supabase=await createClient();
 try{await validateMyArcherTrainingOpenCourseTargetCount(supabase,{courseId,targetCount});}
 catch{redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuille?erreur=validation-open`);}
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuille?courseId=${encodeURIComponent(courseId)}&nombre-final-valide=1`);
}

export async function saveArcherTrainingCourseEquipmentAction(formData:FormData):Promise<void>{
 await requireCurrentAccount();
 const sessionId=value(formData,"session_id"),courseId=value(formData,"course_id");
 const bowRaw=value(formData,"bow_type"),sightRaw=value(formData,"sight_used");
 if(!sessionId||!courseId||!["","compound","recurve","longbow","historical_bow"].includes(bowRaw)||!["","true","false"].includes(sightRaw)){
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuille?courseId=${encodeURIComponent(courseId)}&erreur=equipement`);
 }
 try{
  await saveMyArcherTrainingCourseEquipment(await createClient(),{
   courseId,bowType:bowRaw===""?null:bowRaw as "compound"|"recurve"|"longbow"|"historical_bow",
   sightUsed:sightRaw===""?null:sightRaw==="true",
  });
 }catch{
  redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuille?courseId=${encodeURIComponent(courseId)}&erreur=equipement`);
 }
 redirect(`/v2/archer/seances/${encodeURIComponent(sessionId)}/feuille?courseId=${encodeURIComponent(courseId)}&equipement_enregistre=1`);
}
