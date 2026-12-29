export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { buildTrainingScoringLanes } from "@/lib/data/training-score-calculation";
import { calculateArcherTrainingScorecard, type ArcherTrainingScorecardMark } from "@/lib/v2/archer/training-scorecard-calculation";
import { listMyArcherTrainingCourses } from "@/lib/v2/archer/course-service";
import { listMyArcherTrainingScorecard, listMyArcherTrainingSessions } from "@/lib/v2/archer/training-service";
import ArcherTrainingScorecardEditor from "./scorecard-editor";
import TrainingScorecardHeader from "@/lib/v2/shared/training-scorecard-header";
import ScorecardPrintActions from "../feuilles/[scorecardId]/scorecard-print-actions";
import {saveArcherTrainingCourseEquipmentAction,validateIndividualOpenCourseTargetCountAction} from "@/app/v2/archer/training-actions";

export default async function ArcherTrainingScorecardPage({
 params, searchParams,
}: {
 params: Promise<{ sessionId: string }>;
 searchParams: Promise<{ courseId?: string; "nombre-final-valide"?: string; equipement_enregistre?: string; erreur?: string }>;
}) {
 await requireCurrentAccount();
 const [{sessionId},query] = await Promise.all([params,searchParams]);
 const courseId=query.courseId;
 const supabase = await createClient();
 const [sessions,courses,storedMarks] = await Promise.all([
  listMyArcherTrainingSessions(supabase),
  listMyArcherTrainingCourses(supabase,sessionId),
  listMyArcherTrainingScorecard(supabase,sessionId),
 ]);
 const session=sessions.find((item)=>item.id===sessionId);
 if(!session)notFound();
 if(courses.length===0){
  return <main className="v2-shell v2-auth-shell scorecard-print-root"><section className="v2-auth-card v2-account-card">
   <Link className="v2-auth-brand scorecard-back-link" href={`/v2/archer/seances/${sessionId}/parcours`}>← Retour aux parcours</Link>
   <ScorecardPrintActions/>
   <h1>Feuille de marque</h1><p>Créez d’abord au moins un parcours et sa composition de cibles.</p>
  </section></main>;
 }
 const selected=courses.find((item)=>item.id===courseId)??courses[0];
 const snapshot=selected.configuration_snapshot;
 const ruleset=snapshot.rulesetSnapshot?.configuration;
 const format=ruleset?.shootingFormats?.find((item)=>item.id===snapshot.course.shootingFormatId);
 if(!format||!ruleset)notFound();
 const photoPaths=[...new Set(snapshot.targets.flatMap(target=>[target.target.photoPath,...target.components.map(item=>item.component.photoPath)]).filter((path):path is string=>Boolean(path)))];
 const photoRows=await Promise.all(photoPaths.map(async path=>{const {data}=await supabase.storage.from("archer-training-target-photos").createSignedUrl(path,3600);return[path,data?.signedUrl??""] as const;}));
 const photoUrls=Object.fromEntries(photoRows.filter(([,url])=>Boolean(url)));
 const summaries=courses.map((course)=>{
  const courseSnapshot=course.configuration_snapshot;
  const ids=new Set(courseSnapshot.targets.map((item)=>item.target.id));
  const courseFormatId=courseSnapshot.course.shootingFormatId;
  if(!courseFormatId)throw new Error("Format de tir absent de l’instantané du parcours.");
  const marks:ArcherTrainingScorecardMark[]=storedMarks.filter((mark)=>Boolean(mark.target_id)&&ids.has(mark.target_id!)).map((mark)=>({
   id:mark.id,targetId:mark.target_id!,targetComponentId:mark.target_component_id??undefined,
   targetPositionId:mark.target_position_id??undefined,shotNumber:mark.shot_number,result:mark.result,
   hitZoneId:mark.hit_zone_id??undefined,isSpot:mark.is_spot,createdAt:mark.created_at,
  }));
  return calculateArcherTrainingScorecard({sessionId,snapshot:courseSnapshot,shootingFormatId:courseFormatId,scoringCategoryId:courseSnapshot.course.scoringCategoryId,marks});
 });
 const hasMarks=storedMarks.some((mark)=>Boolean(mark.target_id));
 const total=summaries.reduce((sum,item)=>sum+item.scoreTotal,0);
 const spots=summaries.reduce((sum,item)=>sum+item.spotCount,0);
 const arrows=summaries.reduce((sum,item)=>sum+item.arrowsShot,0);
 const targetsCount=summaries.reduce((sum,item)=>sum+item.targetsShot,0);
 const effectiveTargets=snapshot.targets.filter((target)=>!selected.validated_target_count||Number(target.target.number)<=selected.validated_target_count);
 const lanes=effectiveTargets.flatMap((target)=>{
  const targetLanes=buildTrainingScoringLanes(target,format);
  return targetLanes.map((lane)=>{
   const component=target.components.find((item)=>item.component.id===lane.componentId);
   const position=target.positions.find((item)=>item.id===lane.positionId);
   const zones=ruleset.targetZones.filter((zone)=>zone.targetTypeId===lane.targetTypeId&&Boolean(zone.id)).map((zone)=>{
    const rule=ruleset.scoringRules.find((item)=>item.targetTypeId===lane.targetTypeId&&item.targetZoneId===zone.id&&(!snapshot.course.scoringCategoryId||item.categoryId===snapshot.course.scoringCategoryId));
    const override=format.arrowScoringOverrides?.find((item)=>item.targetZoneId===zone.id&&item.shotNumber===1);
    return {id:zone.id!,code:zone.code,name:zone.name,isSpot:Boolean(zone.isSpot),points:override?.points??rule?.points??0};
   });
   return {
    targetId:target.target.id,targetNumber:Number(target.target.number),targetName:target.target.name||`Cible ${target.target.number}`,photoUrl:photoUrls[component?.component.photoPath??target.target.photoPath??""]||undefined,
    componentId:lane.componentId??"",componentName:component?.component.name??"",
    positionId:lane.positionId??"",positionCode:position?.code??"",
    label:component?.component.name??"Cible simple",
    arrowsAllowed:lane.arrowsAllowed,zones,
    arrows:Array.from({length:lane.arrowsAllowed},(_,index)=>{
     const shotNumber=index+1;
     const mark=storedMarks.find((item)=>item.target_id===lane.targetId&&(item.target_component_id??"")===(lane.componentId??"")&&(item.target_position_id??"")===(lane.positionId??"")&&item.shot_number===shotNumber);
     return {shotNumber,result:mark?.result??"",hitZoneId:mark?.hit_zone_id??""};
    }),
   };
  });
 });
 return <main className="v2-shell v2-auth-shell scorecard-print-root">
  <section className="v2-auth-card v2-account-card" aria-labelledby="scorecard-title">
   <Link className="v2-auth-brand scorecard-back-link" href={`/v2/archer/seances/${sessionId}/parcours`}>← Retour aux parcours</Link>
   <ScorecardPrintActions/>
   <TrainingScorecardHeader sessionTitle={session.title} trainingDate={session.training_date} plannedStartAt={session.planned_start_at} plannedEndAt={session.planned_end_at} location={session.location} courseName={selected.course_name}/>
   {selected.equipment_confirmed_at ? <p className="scorecard-print-only text-xs">Type d’arc : {selected.bow_type ?? "Non renseigné"} · Viseur : {selected.sight_used === null ? "Non renseigné" : selected.sight_used ? "Avec viseur" : "Sans viseur"}</p> : null}
   {query["nombre-final-valide"]==="1" ? <p role="status" className="my-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">Le nombre final de cibles de ce parcours a été validé.</p> : null}
   {query.erreur ? <p role="alert" className="my-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">Impossible de valider ce nombre final. Vérifiez les impacts enregistrés et le nombre de cibles.</p> : null}
   <p className="text-sm text-slate-600">Chaque flèche est associée à une cible, à un composant physique éventuel et à une zone d’impact. Les points sont calculés automatiquement avec le moteur de score V1 et le barème figé dans le parcours.</p>
   {query.equipement_enregistre==="1" ? <p role="status" className="my-3 rounded-lg bg-green-50 p-3 text-sm text-green-800">Les caractéristiques du tir ont été enregistrées.</p> : null}
   {query.erreur==="equipement" ? <p role="alert" className="my-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">Les caractéristiques n’ont pas pu être enregistrées. Elles sont verrouillées dès le premier impact.</p> : null}
   <section className="my-4 rounded-xl border border-slate-200 p-4 scorecard-screen-only">
    <h2 className="font-semibold">Caractéristiques du tir</h2>
    {selected.equipment_confirmed_at ? <p className="mt-2 text-sm">Type d’arc : <strong>{selected.bow_type==="compound"?"Compound":selected.bow_type==="recurve"?"Recurve":selected.bow_type==="longbow"?"Longbow":selected.bow_type==="historical_bow"?"Historical Bow":"Non renseigné"}</strong> · Viseur : <strong>{selected.sight_used===null?"Non renseigné":selected.sight_used?"Avec viseur":"Sans viseur"}</strong></p>
    : storedMarks.some(mark=>Boolean(mark.target_id)&&snapshot.targets.some(target=>target.target.id===mark.target_id)) ? <p className="mt-2 text-sm text-slate-600">Les caractéristiques n’ont pas été confirmées avant la saisie des impacts. Elles ne peuvent plus être modifiées sur cette fiche.</p>
    : <form action={saveArcherTrainingCourseEquipmentAction} className="mt-3 grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="course_id" value={selected.id}/>
      <label className="block space-y-1 text-sm">Type d’arc <select name="bow_type" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Non renseigné</option><option value="compound">Compound</option><option value="recurve">Recurve</option><option value="longbow">Longbow</option><option value="historical_bow">Historical Bow</option></select></label>
      <label className="block space-y-1 text-sm">Viseur <select name="sight_used" defaultValue="" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2"><option value="">Non renseigné</option><option value="true">Avec viseur</option><option value="false">Sans viseur</option></select></label>
      <p className="text-xs text-slate-500 sm:col-span-2">Ces deux informations sont facultatives. Validez même si vous souhaitez les laisser vides.</p>
      <button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white sm:col-span-2">Valider les caractéristiques</button>
     </form>}
   </section>
   <div className="my-4 flex flex-wrap gap-2 scorecard-screen-only">
    {courses.map((course)=><Link key={course.id} className={course.id===selected.id?"rounded-lg bg-blue-700 px-3 py-2 text-sm text-white":"rounded-lg border border-slate-300 px-3 py-2 text-sm"} href={`/v2/archer/seances/${sessionId}/feuille?courseId=${course.id}`}>{course.course_name}</Link>)}
   </div>
   {hasMarks&&<section className="mb-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 sm:grid-cols-4 scorecard-screen-only" aria-label="Résultats calculés">
    <div><strong className="block text-2xl tabular-nums">{total}</strong><span className="text-xs text-slate-600">Points cumulés</span></div>
    <div><strong className="block text-2xl tabular-nums">{spots}</strong><span className="text-xs text-slate-600">Spots comptés</span></div>
    <div><strong className="block text-2xl tabular-nums">{targetsCount}</strong><span className="text-xs text-slate-600">Cibles configurées</span></div>
    <div><strong className="block text-2xl tabular-nums">{arrows}</strong><span className="text-xs text-slate-600">Flèches enregistrées</span></div>
   </section>}
   {snapshot.course.targetMode==="open" && selected.validated_target_count===null ? <form action={validateIndividualOpenCourseTargetCountAction} className="my-4 flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 p-3"><input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="course_id" value={selected.id}/><label className="min-w-0 flex-1 space-y-1 text-sm">Nombre final de cibles effectivement tirées<input name="target_count" type="number" min={1} max={snapshot.targets.length} required className="w-full rounded-lg border border-slate-300 px-3 py-2" placeholder="Nombre final"/></label><button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white">Valider le nombre final</button></form> : null}
   {selected.validated_target_count!==null ? <p className="my-3 text-sm font-medium">Nombre final validé : {selected.validated_target_count} cible(s).</p> : null}
   <ArcherTrainingScorecardEditor sessionId={sessionId} courseId={selected.id} lanes={lanes}/>
   <div className="scorecard-final-score scorecard-print-total"><span>Score final</span><strong>{total} pt</strong><span className="scorecard-final-spots">Nombre de spots : <strong>{spots}</strong></span></div>
   <p className="mt-5 text-xs text-slate-500 scorecard-screen-only">Le résultat est privé et rattaché à votre séance personnelle. Les responsables de votre organisation ne peuvent pas consulter cette feuille d’entraînement.</p>
  </section>
 </main>;
}
