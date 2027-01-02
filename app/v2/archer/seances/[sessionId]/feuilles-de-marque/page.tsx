export const instant = false;

import Link from "next/link";
import {notFound} from "next/navigation";
import {connection} from "next/server";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import ScorecardShareCheckbox from "./scorecard-share-checkbox";
import {createClient} from "@/lib/supabase/server";
import {listMyArcherTrainingSessions} from "@/lib/v2/archer/training-service";
import {listMyArcherTrainingCourses} from "@/lib/v2/archer/course-service";
import {listMyArcherTrainingParticipants,ensureMyArcherTrainingSelfParticipant} from "@/lib/v2/archer/training-participant-service";
import {listMyArcherTrainingParticipantScorecards} from "@/lib/v2/archer/training-participant-scorecard-service";
import {listMyArcherTrainingParticipantArrows} from "@/lib/v2/archer/training-participant-arrow-service";
import {calculateArcherTrainingScorecard,type ArcherTrainingScorecardMark} from "@/lib/v2/archer/training-scorecard-calculation";
import {createMissingArcherTrainingScorecardsAction,validateArcherTrainingPendingScorecardsAction} from "@/app/v2/archer/training-participant-actions";

export default async function ArcherTrainingScorecardsPage({params,searchParams}:{params:Promise<{sessionId:string}>;searchParams:Promise<{fiches_creees?:string;fiches_validees?:string;erreur?:string;partage?:string}>}){
 await connection();const account=await requireCurrentAccount();const [{sessionId},query]=await Promise.all([params,searchParams]);const supabase=await createClient();
 const sessions=await listMyArcherTrainingSessions(supabase);const session=sessions.find(item=>item.id===sessionId);if(!session)notFound();
 if(session.training_mode==="individual") await ensureMyArcherTrainingSelfParticipant(supabase,sessionId);
 const [courses,participants,scorecards]=await Promise.all([
  listMyArcherTrainingCourses(supabase,sessionId),
  listMyArcherTrainingParticipants(supabase,sessionId),
  listMyArcherTrainingParticipantScorecards(supabase,sessionId),
 ]);
 const active=participants.filter(item=>item.status!=="withdrawn");
 const activeParticipantIds=new Set(active.map(item=>item.id));
 const {data:shareData,error:shareError}=await supabase.rpc("get_my_archer_training_scorecard_share_offers",{p_session_id:sessionId});
 if(shareError)throw new Error("Impossible de charger l’état des partages de fiches.");
 const shareOffers=(Array.isArray(shareData)?shareData:[]) as Array<{scorecard_id:string;status:"pending"|"accepted"|"declined"}>;
 const shareByScorecard=new Map(shareOffers.map(item=>[item.scorecard_id,item.status]));
 const grouped=await Promise.all(courses.map(async course=>{
  const sheets=scorecards.filter(sheet=>sheet.course_id===course.id);
  const activeSheets=sheets.filter(sheet=>activeParticipantIds.has(sheet.participant_id));
  const rows=await Promise.all(sheets.map(async sheet=>{
   const arrows=await listMyArcherTrainingParticipantArrows(supabase,sheet.id);
   const snapshot=course.configuration_snapshot,formatId=snapshot.course.shootingFormatId;
   const format=snapshot.rulesetSnapshot?.configuration.shootingFormats?.find(item=>item.id===formatId);
   let score=0,spots=arrows.filter(item=>item.is_spot).length,arrowsShot=0;
   if(format&&formatId){
    const marks:ArcherTrainingScorecardMark[]=arrows.map(item=>({id:item.id,targetId:item.target_id,targetComponentId:item.target_component_id??undefined,targetPositionId:item.target_position_id??undefined,shotNumber:item.shot_number,result:item.result,hitZoneId:item.hit_zone_id??undefined,isSpot:item.is_spot,createdAt:item.created_at}));
    const summary=calculateArcherTrainingScorecard({sessionId,snapshot,shootingFormatId:formatId,scoringCategoryId:snapshot.course.scoringCategoryId,marks,validatedTargetCount:sheet.validated_target_count??course.validated_target_count??undefined});
    score=summary.scoreTotal;spots=summary.spotCount;arrowsShot=summary.arrowsShot;
   }
   return {sheet,arrows,score,spots,arrowsShot};
  }));
  return {course,rows,activeSheetCount:activeSheets.length,hasActivePending:activeSheets.some(sheet=>sheet.status==="in_progress")};
 }));
 const completed=scorecards.filter(item=>activeParticipantIds.has(item.participant_id)&&item.status==="completed").length;
 const total=active.length*courses.length;
 return <main className="v2-shell v2-auth-shell"><section className="v2-auth-card v2-account-card">
  <Link className="v2-auth-brand" href={`/v2/archer/seances/${sessionId}`}>← Retour à la gestion de l’entraînement</Link>
  <p className="v2-eyebrow">ESPACE ARCHER · GESTION DE L’ACTIVITÉ</p><h1>Feuilles de marque</h1>
  <p className="v2-auth-intro">{session.title}</p>
  <p className="my-3 text-sm text-slate-600">Chaque parcours possède sa propre fiche par participant. Tous les parcours de cet entraînement sont présentés ci-dessous.</p>
  {query.fiches_creees!==undefined?<p className="v2-auth-success" role="status">{Number(query.fiches_creees)} fiche(s) manquante(s) créée(s).</p>:null}
  {query.fiches_validees!==undefined?<p className="v2-auth-success" role="status">{Number(query.fiches_validees)} fiche(s) en attente validée(s).</p>:null}
  {query.erreur==="creation"?<p className="v2-auth-error" role="alert">Les fiches manquantes n’ont pas pu être créées.</p>:query.erreur==="validation"?<p className="v2-auth-error" role="alert">Les fiches en attente n’ont pas pu être validées.</p>:query.erreur==="partage"?<p className="v2-auth-error" role="alert">La proposition de partage n’a pas pu être envoyée. Vérifiez que la fiche est terminée et que le participant possède un compte Archer.</p>:null}
  {query.partage==="1"?<p className="v2-auth-success" role="status">La proposition de partage a été envoyée au participant.</p>:null}
  <section className="v2-org-card"><h2 className="font-semibold">Création des fiches</h2><p className="mt-1 text-sm">{courses.length} parcours · {active.length} participant(s) actif(s) · une fiche par participant et par parcours.</p><p className="mt-1 text-sm font-medium">{completed} / {total} fiche(s) terminée(s)</p><form action={createMissingArcherTrainingScorecardsAction} className="mt-3"><input type="hidden" name="session_id" value={sessionId}/><button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white">Créer les fiches manquantes de tous les parcours</button></form><form action={validateArcherTrainingPendingScorecardsAction} className="mt-2"><input type="hidden" name="session_id" value={sessionId}/><button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Valider les fiches en attente</button></form></section>
  {courses.length===0?<p className="mt-4 rounded-lg border border-dashed p-4 text-sm text-slate-600">Aucun parcours n’est encore configuré. <Link className="underline" href={`/v2/archer/seances/${sessionId}/parcours`}>Configurer les parcours</Link>.</p>:null}
  <div className="mt-5 space-y-5">{grouped.map(({course,rows,activeSheetCount,hasActivePending})=><section className="v2-org-empty" key={course.id}>
   <h2>{course.course_order}. {course.course_name}</h2><p className="text-sm text-slate-600">{course.configuration_snapshot.targets.length} cible(s) dans ce parcours · {activeSheetCount} / {active.length} fiche(s) créée(s)</p>
   {activeSheetCount<active.length?<form action={createMissingArcherTrainingScorecardsAction} className="mt-2 inline-block"><input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="course_id" value={course.id}/><button type="submit" className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Créer les fiches manquantes ({active.length-activeSheetCount})</button></form>:null}
   {hasActivePending?<form action={validateArcherTrainingPendingScorecardsAction} className="mt-2 inline-block"><input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="course_id" value={course.id}/><button type="submit" className="ml-2 rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium">Valider les fiches en attente</button></form>:null}
   {rows.length===0?<p className="mt-2 text-sm">Aucune fiche créée pour ce parcours.</p>:<div className="mt-3 space-y-3">{rows.map(({sheet,arrows,score,spots,arrowsShot})=><article className="v2-org-card" key={sheet.id}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{sheet.participant_first_name} {sheet.participant_last_name}</h3><p className="text-xs text-slate-500">{sheet.participant_is_visitor?"Visiteur":"Archer"}{participants.find(item=>item.id===sheet.participant_id)?.status==="withdrawn"?" · Retiré de la séance":participants.find(item=>item.id===sheet.participant_id)?.status==="completed"?" · Participation terminée":""}</p></div><span className="v2-org-status is-verified">{sheet.status==="completed"?"Terminée":"En cours"}</span></div>
    <p className="mt-2 font-semibold">{score} points</p><p className="text-sm text-slate-600">{spots} spot(s)</p><p className="text-sm text-slate-600">{new Set(arrows.map(item=>item.target_id)).size} cible(s) · {arrowsShot} flèche(s) tirée(s)</p>
    <Link className="v2-org-edit-link mt-2 inline-block" href={`/v2/archer/seances/${sessionId}/feuilles/${sheet.id}`}>Ouvrir la feuille →</Link>
    {(()=>{const participant=participants.find(item=>item.id===sheet.participant_id);const canOffer=!sheet.participant_is_visitor&&Boolean(participant?.archer_account_id)&&participant?.archer_account_id!==account.id;return canOffer?<ScorecardShareCheckbox sessionId={sessionId} scorecardId={sheet.id} status={shareByScorecard.get(sheet.id)??null} enabled={sheet.status==="completed"}/>:null;})()}
   </article>)}</div>}
  </section>)}</div>
 </section></main>;
}
