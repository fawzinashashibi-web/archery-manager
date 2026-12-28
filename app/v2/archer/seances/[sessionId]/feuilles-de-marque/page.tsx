export const instant = false;

import Link from "next/link";
import {notFound} from "next/navigation";
import {connection} from "next/server";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {listMyArcherTrainingSessions} from "@/lib/v2/archer/training-service";
import {listMyArcherTrainingCourses} from "@/lib/v2/archer/course-service";
import {listMyArcherTrainingParticipants} from "@/lib/v2/archer/training-participant-service";
import {listMyArcherTrainingParticipantScorecards} from "@/lib/v2/archer/training-participant-scorecard-service";
import {listMyArcherTrainingParticipantArrows} from "@/lib/v2/archer/training-participant-arrow-service";
import {calculateArcherTrainingScorecard,type ArcherTrainingScorecardMark} from "@/lib/v2/archer/training-scorecard-calculation";

export default async function ArcherTrainingScorecardsPage({params}:{params:Promise<{sessionId:string}>}){
 await connection();await requireCurrentAccount();const {sessionId}=await params;const supabase=await createClient();
 const sessions=await listMyArcherTrainingSessions(supabase);const session=sessions.find(item=>item.id===sessionId);if(!session)notFound();
 const [courses,participants,scorecards]=await Promise.all([
  listMyArcherTrainingCourses(supabase,sessionId),
  listMyArcherTrainingParticipants(supabase,sessionId),
  listMyArcherTrainingParticipantScorecards(supabase,sessionId),
 ]);
 const active=participants.filter(item=>item.status==="present");
 const grouped=await Promise.all(courses.map(async course=>{
  const sheets=scorecards.filter(sheet=>sheet.course_id===course.id);
  const rows=await Promise.all(sheets.map(async sheet=>{
   const arrows=await listMyArcherTrainingParticipantArrows(supabase,sheet.id);
   const snapshot=course.configuration_snapshot,formatId=snapshot.course.shootingFormatId;
   const format=snapshot.rulesetSnapshot?.configuration.shootingFormats?.find(item=>item.id===formatId);
   let score=0,spots=arrows.filter(item=>item.is_spot).length;
   if(format&&formatId){
    const marks:ArcherTrainingScorecardMark[]=arrows.map(item=>({id:item.id,targetId:item.target_id,targetComponentId:item.target_component_id??undefined,targetPositionId:item.target_position_id??undefined,shotNumber:item.shot_number,result:item.result,hitZoneId:item.hit_zone_id??undefined,isSpot:item.is_spot,createdAt:item.created_at}));
    score=calculateArcherTrainingScorecard({sessionId,snapshot,shootingFormatId:formatId,scoringCategoryId:snapshot.course.scoringCategoryId,marks,validatedTargetCount:sheet.validated_target_count??course.validated_target_count??undefined}).scoreTotal;
   }
   return {sheet,arrows,score,spots};
  }));
  return {course,rows};
 }));
 const completed=scorecards.filter(item=>item.status==="completed").length;
 const total=active.length*courses.length;
 return <main className="v2-shell v2-auth-shell"><section className="v2-auth-card v2-account-card">
  <Link className="v2-auth-brand" href={`/v2/archer/seances/${sessionId}`}>← Retour à la gestion de l’entraînement</Link>
  <p className="v2-eyebrow">ESPACE ARCHER · GESTION DE L’ACTIVITÉ</p><h1>Feuilles de marque</h1>
  <p className="v2-auth-intro">{session.title}</p>
  <p className="my-3 text-sm text-slate-600">Chaque parcours possède sa propre fiche par participant. Tous les parcours de cet entraînement sont présentés ci-dessous.</p>
  <section className="v2-org-card"><h2 className="font-semibold">Création des fiches</h2><p className="mt-1 text-sm">{courses.length} parcours · {active.length} participant(s) actif(s) · une fiche par participant et par parcours.</p><p className="mt-1 text-sm font-medium">{completed} / {total} fiche(s) terminée(s)</p><p className="mt-2 text-xs text-slate-500">Les fiches manquantes sont générées automatiquement à l’ajout d’un participant ou d’un parcours.</p></section>
  {courses.length===0?<p className="mt-4 rounded-lg border border-dashed p-4 text-sm text-slate-600">Aucun parcours n’est encore configuré. <Link className="underline" href={`/v2/archer/seances/${sessionId}/parcours`}>Configurer les parcours</Link>.</p>:null}
  <div className="mt-5 space-y-5">{grouped.map(({course,rows})=><section className="v2-org-empty" key={course.id}>
   <h2>{course.course_order}. {course.course_name}</h2><p className="text-sm text-slate-600">{course.configuration_snapshot.targets.length} cible(s) dans ce parcours · {rows.length} / {active.length} fiche(s) créée(s)</p>
   {rows.length===0?<p className="mt-2 text-sm">Aucune fiche créée pour ce parcours.</p>:<div className="mt-3 space-y-3">{rows.map(({sheet,arrows,score,spots})=><article className="v2-org-card" key={sheet.id}>
    <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-semibold">{sheet.participant_first_name} {sheet.participant_last_name}</h3><p className="text-xs text-slate-500">{sheet.participant_is_visitor?"Visiteur":"Archer"}</p></div><span className="v2-org-status is-verified">{sheet.status==="completed"?"Terminée":"En cours"}</span></div>
    <p className="mt-2 font-semibold">{score} points</p><p className="text-sm text-slate-600">{spots} spot(s)</p><p className="text-sm text-slate-600">{new Set(arrows.map(item=>item.target_id)).size} cible(s) · {arrows.length} flèche(s) tirée(s)</p>
    <Link className="v2-org-edit-link mt-2 inline-block" href={`/v2/archer/seances/${sessionId}/feuilles/${sheet.id}`}>Ouvrir la feuille →</Link>
   </article>)}</div>}
  </section>)}</div>
 </section></main>;
}
