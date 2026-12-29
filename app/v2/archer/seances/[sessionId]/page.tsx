export const instant = false;

import Link from "next/link";
import {notFound} from "next/navigation";
import {connection} from "next/server";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {listMyArcherTrainingSessions} from "@/lib/v2/archer/training-service";
import {listMyArcherTrainingCourses} from "@/lib/v2/archer/course-service";
import {listMyArcherTrainingParticipants,ensureMyArcherTrainingSelfParticipant} from "@/lib/v2/archer/training-participant-service";
import {listMyArcherTrainingParticipantScorecards} from "@/lib/v2/archer/training-participant-scorecard-service";

export default async function ArcherTrainingOverviewPage({params,searchParams}:{params:Promise<{sessionId:string}>;searchParams:Promise<{erreur?:string}>}){
 await connection();await requireCurrentAccount();
 const [{sessionId},query]=await Promise.all([params,searchParams]);
 const supabase=await createClient();
 const sessions=await listMyArcherTrainingSessions(supabase);
 const session=sessions.find(item=>item.id===sessionId);if(!session)notFound();
 if(session.training_mode==="individual") await ensureMyArcherTrainingSelfParticipant(supabase,sessionId);
 const [courses,participants,scorecards]=await Promise.all([
  listMyArcherTrainingCourses(supabase,sessionId),
  listMyArcherTrainingParticipants(supabase,sessionId),
  listMyArcherTrainingParticipantScorecards(supabase,sessionId),
 ]);
 const activeParticipants=participants.filter(item=>item.status!=="withdrawn");
 const activeParticipantIds=new Set(activeParticipants.map(item=>item.id));
 const totalSheets=activeParticipants.length*courses.length;
 const completedSheets=scorecards.filter(item=>activeParticipantIds.has(item.participant_id)&&item.status==="completed").length;
 const start=session.planned_start_at?new Date(session.planned_start_at).getTime():new Date(session.training_date+"T00:00:00").getTime();
 const end=session.planned_end_at?new Date(session.planned_end_at).getTime():null;
 const now=Date.now();
 const status=session.actual_end_at|| (end!==null&&end<now&&totalSheets>0&&completedSheets>=totalSheets)
  ?"Terminé":courses.length===0||totalSheets===0||completedSheets<totalSheets?"Incomplet":now>=start?"En cours":"En cours";
 const dateFormat=new Intl.DateTimeFormat("fr-FR",{dateStyle:"long",timeZone:"UTC"});
 return <main className="v2-shell v2-auth-shell"><section className="v2-auth-card v2-account-card">
  <Link className="v2-auth-brand" href="/v2/archer/activites/entrainements/journal">← Retour au journal des entraînements</Link>
  <p className="v2-eyebrow">ESPACE ARCHER · GESTION DE L’ENTRAÎNEMENT</p>
  <section className="v2-org-empty" aria-labelledby="training-info-title">
   <h1 id="training-info-title">Informations &amp; Gestion</h1>
   <div className="v2-org-card">
    <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-sm font-semibold text-slate-600">{session.training_mode==="collective"?"Entraînement collectif":"Entraînement individuel"}</p><h2 className="mt-1 text-xl font-semibold">{session.title}</h2></div><span className="v2-org-status is-verified">{status}</span></div>
    <p className="mt-3">{dateFormat.format(new Date(session.training_date+"T12:00:00Z"))}</p>
    <p className="text-sm text-slate-600">Début : {session.planned_start_at?new Date(session.planned_start_at).toLocaleString("fr-FR"):"Non renseigné"} · Fin : {session.planned_end_at?new Date(session.planned_end_at).toLocaleString("fr-FR"):"Non renseignée"}</p>
    {session.location?<p className="mt-1 text-sm">Lieu : {session.location}</p>:null}
    <div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="rounded-lg bg-slate-50 p-3"><strong className="block text-2xl tabular-nums">{activeParticipants.length}</strong><span className="text-sm text-slate-600">Participant(s) actif(s)</span></div><div className="rounded-lg bg-slate-50 p-3"><strong className="block text-2xl tabular-nums">{completedSheets} / {totalSheets}</strong><span className="text-sm text-slate-600">Fiches de marque terminées</span></div></div>
   </div>
   {query.erreur==="participant"?<p className="v2-auth-error" role="alert">La fiche du participant Archer n’a pas pu être créée. Vérifiez que votre profil comporte un prénom et un nom.</p>:null}
  </section>
  <section className="v2-org-empty mt-6" aria-labelledby="training-management-title">
   <h2 id="training-management-title">Gestion de l’entraînement</h2>
   <div className="mt-3 grid gap-4">
    <article className="v2-org-card"><h3 className="text-lg font-semibold">Participants</h3><p className="mt-1 text-sm text-slate-600">Ajoutez les archers présents ou les visiteurs et suivez leur participation.</p><Link className="v2-org-edit-link mt-3 inline-block" href={`/v2/archer/seances/${sessionId}/participants`}>Gérer les participants →</Link></article>
    <article className="v2-org-card"><h3 className="text-lg font-semibold">Parcours et cibles</h3><p className="mt-1 text-sm text-slate-600">Définissez le nombre de cibles ou choisissez l’entraînement libre, puis préparez les cibles simples ou composées.</p><Link className="v2-org-edit-link mt-3 inline-block" href={`/v2/archer/seances/${sessionId}/parcours`}>Configurer les parcours →</Link></article>
    <article className="v2-org-card"><h3 className="text-lg font-semibold">Feuilles de marque</h3><p className="mt-1 text-sm text-slate-600">Consultez les résultats enregistrés. Ouvrir une fiche permet aussi de la modifier, même après la clôture de l’entraînement.</p><Link className="v2-org-edit-link mt-3 inline-block" href={`/v2/archer/seances/${sessionId}/feuilles-de-marque`}>Ouvrir les feuilles →</Link></article>
   </div>
  </section>
 </section></main>;
}
