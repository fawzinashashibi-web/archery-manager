export const instant = false;

import Link from "next/link";
import {connection} from "next/server";
import {notFound} from "next/navigation";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {buildTrainingScoringLanes} from "@/lib/data/training-score-calculation";
import {resolveArrowPoints,resolveSequenceArrowNumber} from "@/lib/data/shooting-configuration";
import {getTrainingScoreFormatKind,selectTrainingScoreZones} from "@/lib/data/training-score-options";
import {calculateArcherTrainingScorecard,type ArcherTrainingScorecardMark} from "@/lib/v2/archer/training-scorecard-calculation";
import {listMyArcherTrainingCourses} from "@/lib/v2/archer/course-service";
import {listMyArcherTrainingSessions} from "@/lib/v2/archer/training-service";
import {listMyArcherTrainingParticipantScorecards} from "@/lib/v2/archer/training-participant-scorecard-service";
import {listMyArcherTrainingParticipantArrows} from "@/lib/v2/archer/training-participant-arrow-service";
import ArcherTrainingParticipantScorecardEditor from "./scorecard-editor";
import TrainingScorecardHeader from "@/lib/v2/shared/training-scorecard-header";
import ScorecardPrintActions from "./scorecard-print-actions";
import {saveArcherTrainingParticipantScorecardEquipmentAction,validateArcherTrainingParticipantTargetCountAction} from "@/app/v2/archer/training-participant-actions";
export default async function Page({params,searchParams}:{params:Promise<{sessionId:string;scorecardId:string}>;searchParams:Promise<{erreur?:string;enregistre?:string;nombre_valide?:string;equipement_enregistre?:string;cible_validee?:string}>}){
 await connection();await requireCurrentAccount();const [{sessionId,scorecardId},query]=await Promise.all([params,searchParams]);const supabase=await createClient();
 const sessions=await listMyArcherTrainingSessions(supabase);const session=sessions.find(item=>item.id===sessionId);if(!session)notFound();
 const [courses,sheets]=await Promise.all([listMyArcherTrainingCourses(supabase,sessionId),listMyArcherTrainingParticipantScorecards(supabase,sessionId)]);
 const sheet=sheets.find(item=>item.id===scorecardId);if(!sheet)notFound();
 const course=courses.find(item=>item.id===sheet.course_id);if(!course)notFound();
 const [arrows,validatedTargetsResult]=await Promise.all([
  listMyArcherTrainingParticipantArrows(supabase,scorecardId),
  supabase.rpc("get_my_archer_training_participant_validated_targets",{p_scorecard_id:scorecardId}),
 ]);
 if(validatedTargetsResult.error)throw new Error("Impossible de charger l’état de validation des cibles.");
 const validatedTargetIds=Array.isArray(validatedTargetsResult.data)?validatedTargetsResult.data.filter((id):id is string=>typeof id==="string"):[];

 const snapshot=course.configuration_snapshot,ruleset=snapshot.rulesetSnapshot?.configuration;
 const shootingFormatId=snapshot.course.shootingFormatId;const format=ruleset?.shootingFormats?.find(item=>item.id===shootingFormatId);if(!shootingFormatId||!format||!ruleset)notFound();
 const photoPaths=[...new Set(snapshot.targets.flatMap(target=>[target.target.photoPath,...target.components.map(item=>item.component.photoPath)]).filter((path):path is string=>Boolean(path)))];
 const photoRows=await Promise.all(photoPaths.map(async path=>{const {data}=await supabase.storage.from("archer-training-target-photos").createSignedUrl(path,3600);return[path,data?.signedUrl??""] as const;}));
 const photoUrls=Object.fromEntries(photoRows.filter(([,url])=>Boolean(url)));
 const effectiveTargetCount=sheet.validated_target_count!==null&&course.validated_target_count!==null?Math.min(sheet.validated_target_count,course.validated_target_count):sheet.validated_target_count??course.validated_target_count;const orderedTargets=snapshot.targets.slice().sort((a,b)=>a.target.number.localeCompare(b.target.number,undefined,{numeric:true}));const visibleTargets=effectiveTargetCount===null||effectiveTargetCount===undefined?orderedTargets:orderedTargets.slice(0,effectiveTargetCount);
 const scoreFormatKind=getTrainingScoreFormatKind(format,snapshot.rulesetSnapshot?.rulesetName);
 const lanes=visibleTargets.flatMap(target=>{
  const targetLanes=buildTrainingScoringLanes(target,format);
  return targetLanes.map((lane,laneIndex)=>{
   const component=target.components.find(item=>item.component.id===lane.componentId);
   const allowedZones=selectTrainingScoreZones(ruleset.targetZones,lane.targetTypeId,format,snapshot.rulesetSnapshot?.rulesetName)
    .filter(zone=>typeof zone.id==="string");
   const scoringRules=ruleset.scoringRules.filter(rule=>rule.result==="hit");
   const targetScoringConfiguration=target.shootingConfigurations.find(item=>item.configuration.shootingFormatId===shootingFormatId)?.configuration;
   const spotCountingEnabled=targetScoringConfiguration?.spotCounting?.enabled??true;
   const maxSpotsPerLane=targetScoringConfiguration?.spotCounting?.maxPerComponent??format.spotCounting?.maxPerComponent;
   const zones=allowedZones.map(zone=>({
    id:zone.id!,code:zone.code,name:zone.name,isSpot:Boolean(zone.isSpot)||zone.code.toUpperCase()==="SPOT",
    pointsByShot:Array.from({length:lane.arrowsAllowed},(_,index)=>{
     const sequenceNumber=resolveSequenceArrowNumber(targetLanes,laneIndex,index+1);
     return resolveArrowPoints({format,rules:scoringRules,categoryId:snapshot.course.scoringCategoryId,categoryIds:(ruleset.categories??[]).map(item=>item.id),targetTypeId:lane.targetTypeId,targetZoneId:zone.id!,shotNumber:sequenceNumber});
    }),
   }));
   return{targetId:target.target.id,targetNumber:Number(target.target.number),targetName:target.target.name||`Cible ${target.target.number}`,photoUrl:photoUrls[component?.component.photoPath??target.target.photoPath??""]||undefined,
    componentId:lane.componentId??"",positionId:lane.positionId??"",
    label:component?.component.name??"Cible simple",
    arrowsAllowed:lane.arrowsAllowed,scoreAggregation:targetScoringConfiguration?.scoreAggregation??format.scoreAggregation??"sum",spotCountingEnabled,maxSpotsPerLane,isAnimalRound:scoreFormatKind==="animal_round",isTwoShoot:scoreFormatKind==="two_shoot",zones,
    arrows:Array.from({length:lane.arrowsAllowed},(_,index)=>{const shotNumber=index+1;const mark=arrows.find(item=>item.target_id===lane.targetId&&(item.target_component_id??"")===(lane.componentId??"")&&(item.target_position_id??"")===(lane.positionId??"")&&item.shot_number===shotNumber);return{shotNumber,sequenceNumber:resolveSequenceArrowNumber(targetLanes,laneIndex,shotNumber),result:mark?.result??"",hitZoneId:mark?.hit_zone_id??"",isSpot:mark?.is_spot??false};})
   };
  });
 });
 const marks:ArcherTrainingScorecardMark[]=arrows.map(item=>({id:item.id,targetId:item.target_id,targetComponentId:item.target_component_id??undefined,targetPositionId:item.target_position_id??undefined,shotNumber:item.shot_number,result:item.result,hitZoneId:item.hit_zone_id??undefined,isSpot:item.is_spot,createdAt:item.created_at}));
 const summary=calculateArcherTrainingScorecard({sessionId,snapshot,shootingFormatId:shootingFormatId as string,scoringCategoryId:snapshot.course.scoringCategoryId,marks,validatedTargetCount:effectiveTargetCount??undefined});
 return <main className="v2-shell v2-auth-shell scorecard-print-root"><section className="v2-auth-card v2-account-card">
  <Link className="v2-auth-brand scorecard-back-link" href={`/v2/archer/seances/${sessionId}/feuilles-de-marque`}>← Retour aux feuilles de marque</Link>
  <ScorecardPrintActions/>
  <TrainingScorecardHeader sessionTitle={session.title} trainingDate={session.training_date} plannedStartAt={session.planned_start_at} plannedEndAt={session.planned_end_at} location={session.location} courseName={course.course_name} participantName={`${sheet.participant_first_name} ${sheet.participant_last_name}`}/>
  <section className="scorecard-print-only mb-2 rounded border border-slate-300 p-2 text-sm" aria-label="Catégorie et caractéristiques du tir">
   <p><strong>Catégorie de tir :</strong> {ruleset.categories?.find(item=>item.id===snapshot.course.scoringCategoryId)?.name ?? "Non renseignée"}</p>
   <p><strong>Type d’arc :</strong> {sheet.bow_type==="compound"?"Compound":sheet.bow_type==="recurve"?"Recurve":sheet.bow_type==="longbow"?"Longbow":sheet.bow_type==="historical_bow"?"Historical Bow":"Non renseigné"} · <strong>Viseur :</strong> {sheet.sight_used===null?"Non renseigné":sheet.sight_used?"Avec viseur":"Sans viseur"}</p>
  </section>
  <section className="v2-org-card mb-5 scorecard-screen-only">
   <h2 className="font-semibold">Caractéristiques du tir</h2>
   {sheet.equipment_confirmed_at ? <p className="mt-2 text-sm">Type d’arc : <strong>{sheet.bow_type==="compound"?"Compound":sheet.bow_type==="recurve"?"Recurve":sheet.bow_type==="longbow"?"Longbow":sheet.bow_type==="historical_bow"?"Historical Bow":"Non précisé"}</strong> · Viseur : <strong>{sheet.sight_used===null?"Non précisé":sheet.sight_used?"Avec viseur":"Sans viseur"}</strong></p>
    : arrows.length>0 ? <p className="mt-2 text-sm text-slate-600">Les caractéristiques n’ont pas été renseignées avant la saisie des impacts. Elles ne peuvent plus être modifiées sur cette fiche.</p>
    : <form action={saveArcherTrainingParticipantScorecardEquipmentAction} className="mt-3 grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="scorecard_id" value={sheet.id}/>
      <label className="block space-y-1 text-sm">Type d’arc <select name="bow_type" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Non renseigné</option><option value="compound">Compound</option><option value="recurve">Recurve</option><option value="longbow">Longbow</option><option value="historical_bow">Historical Bow</option></select></label>
      <label className="block space-y-1 text-sm">Viseur <select name="sight_used" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Non renseigné</option><option value="true">Avec viseur</option><option value="false">Sans viseur</option></select></label>
      <p className="text-xs text-slate-500 sm:col-span-2">Les deux informations sont facultatives. Validez même si vous souhaitez les laisser vides.</p>
      <button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white sm:col-span-2">Valider les caractéristiques</button>
     </form>}
  </section>
  {query.enregistre==="1"?<p className="v2-auth-success scorecard-screen-only" role="status">L’impact a été enregistré.</p>:null}{query.cible_validee==="1"?<p className="v2-auth-success scorecard-screen-only" role="status">La cible a été validée.</p>:null}{query.equipement_enregistre==="1"?<p className="v2-auth-success scorecard-screen-only" role="status">Les caractéristiques du tir ont été enregistrées.</p>:null}{query.nombre_valide==="1"?<p className="v2-auth-success scorecard-screen-only" role="status">Le nombre de cibles de cette fiche a été validé.</p>:null}
  {query.erreur?<p className="v2-auth-error scorecard-screen-only" role="alert">{query.erreur==="equipement"?"Les caractéristiques du tir n’ont pas pu être enregistrées. Vérifiez la fiche et réessayez.":query.erreur==="validation"?"Le nombre de cibles n’a pas pu être validé. Vérifiez qu’aucun impact n’a été saisi au-delà de ce nombre.":query.erreur==="validation-cible"?"La cible n’a pas pu être validée. Actualisez la fiche et réessayez.":"L’impact n’a pas pu être enregistré. Vérifiez la flèche et sa zone."}</p>:null}
  <section className="v2-org-card scorecard-screen-only"><h2>Résultat de la fiche</h2><p>{summary.scoreTotal} point(s) · {summary.spotCount} spot(s) · {summary.targetsShot} cible(s) · {summary.arrowsShot} flèche(s) tirée(s)</p>{sheet.validated_target_count ? <p className="mt-2 text-sm font-medium">Nombre individuel validé : {sheet.validated_target_count} cible(s).</p> : session.training_mode==="collective" && snapshot.course.targetMode==="open" && sheet.status==="in_progress" ? <form action={validateArcherTrainingParticipantTargetCountAction} className="mt-3 flex flex-wrap items-end gap-2"><input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="scorecard_id" value={sheet.id}/><label className="min-w-0 flex-1 space-y-1 text-sm">Nombre de cibles effectivement tirées par ce participant<input name="target_count" type="number" min={1} max={course.validated_target_count ?? snapshot.targets.length} required className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2" placeholder="Nombre final"/></label><button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white">Valider cette fiche</button></form> : null}</section>
  <ArcherTrainingParticipantScorecardEditor sessionId={sessionId} scorecardId={scorecardId} lanes={lanes} validatedTargetIds={validatedTargetIds} markerName={session.training_mode === "individual" ? `${sheet.participant_first_name} ${sheet.participant_last_name}` : undefined}/>
 </section></main>;
}
