import Link from "next/link";
import {notFound} from "next/navigation";
import {Suspense} from "react";
import {connection} from "next/server";
import {requireCurrentAccount} from "@/lib/supabase/auth";
import {createClient} from "@/lib/supabase/server";
import {listMyArcherTrainingSessions} from "@/lib/v2/archer/training-service";
import {listMyArcherTrainingParticipants} from "@/lib/v2/archer/training-participant-service";
import {listMyArcherTrainingParticipantScorecards} from "@/lib/v2/archer/training-participant-scorecard-service";
import {searchMyArcherTrainingCandidates} from "@/lib/v2/archer/training-participant-service";
import {addArcherTrainingParticipantByAccountAction,addArcherTrainingVisitorAction,removeArcherTrainingParticipantAction,updateArcherTrainingParticipantStatusAction} from "../../../training-participant-actions";
type Query={archer_ajoute?:string;visiteur_ajoute?:string;supprime?:string;statut_enregistre?:string;erreur?:string;q?:string};
async function Content({params,searchParams}:{params:Promise<{sessionId:string}>;searchParams:Promise<Query>}){
 await connection();await requireCurrentAccount();const {sessionId}=await params;const query=await searchParams;const supabase=await createClient();
 const sessions=await listMyArcherTrainingSessions(supabase);const session=sessions.find(item=>item.id===sessionId);if(!session)notFound();
 const [participants,scorecards,candidates]=await Promise.all([listMyArcherTrainingParticipants(supabase,sessionId),listMyArcherTrainingParticipantScorecards(supabase,sessionId),session.training_mode==="collective"&&query.q&&query.q.trim().length>=2?searchMyArcherTrainingCandidates(supabase,{sessionId,query:query.q}):Promise.resolve([])]);
 return <section className="v2-auth-card v2-account-card">
  <Link className="v2-auth-brand" href={`/v2/archer/seances/${sessionId}`}>← Retour à la gestion de l’entraînement</Link>
  <p className="v2-eyebrow">ESPACE ARCHER · PARTICIPANTS</p>
  <h1>Participants</h1><p className="text-sm text-slate-600">{session.training_mode==="individual"?"Entraînement individuel : l’Archer créateur est automatiquement le participant de cette séance.":"Entraînement collectif : ajoutez les archers et visiteurs présents."}</p><p className="v2-auth-intro">{session.title} · {new Intl.DateTimeFormat("fr-FR",{dateStyle:"long",timeZone:"UTC"}).format(new Date(session.training_date+"T12:00:00Z"))}{session.planned_start_at ? " · " + session.planned_start_at.slice(11,16) : ""}{session.planned_end_at ? " – " + session.planned_end_at.slice(11,16) : ""}</p>
  {query.archer_ajoute==="1"?<p className="v2-auth-success" role="status">L’archer a été ajouté à la séance.</p>:null}
  {query.visiteur_ajoute==="1"?<p className="v2-auth-success" role="status">Le visiteur a été ajouté à la séance.</p>:null}
  {query.supprime==="1"?<p className="v2-auth-success" role="status">Le participant a été retiré de la séance.</p>:null}
  {query.statut_enregistre==="1"?<p className="v2-auth-success" role="status">Le statut du participant a été enregistré.</p>:null}
  {query.erreur?<p className="v2-auth-error" role="alert">{query.erreur==="archer"?"Aucun compte Archer actif correspondant à cette adresse n’a été trouvé, ou cet archer participe déjà à la séance.":query.erreur==="visiteur"?"Le visiteur n’a pas pu être ajouté. Vérifiez son prénom et son nom.":"La modification de la liste des participants a échoué."}</p>:null}
  {session.training_mode==="collective" ? <>
  <section className="v2-org-empty"><h2>Rechercher un Archer</h2>
   <p>Recherchez dans les comptes Archer actifs de l’application par prénom ou par nom. Seuls le prénom et le nom seront affichés dans cette séance.</p>
   <form method="get" className="v2-auth-form"><label htmlFor="participant-search">Nom ou prénom</label><input id="participant-search" name="q" minLength={2} maxLength={100} defaultValue={query.q??""} placeholder="Ex. Martin ou Julie"/><button type="submit">Rechercher</button></form>
   {query.q&&query.q.trim().length>=2?<div className="mt-3 space-y-2">{candidates.length===0?<p className="text-sm text-slate-600">Aucun Archer disponible ne correspond à cette recherche.</p>:candidates.map(candidate=><form key={candidate.account_id} action={addArcherTrainingParticipantByAccountAction} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3"><input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="archer_account_id" value={candidate.account_id}/><strong>{candidate.first_name} {candidate.last_name}</strong><button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white">Ajouter</button></form>)}</div>:null}
  </section>
  <section className="v2-org-empty"><h2>Ajouter un Visiteur</h2><p>Un Visiteur ne reçoit pas de compte Archer : son identité est enregistrée uniquement pour cette séance.</p>
   <form action={addArcherTrainingVisitorAction} className="v2-auth-form"><input type="hidden" name="session_id" value={sessionId}/><label htmlFor="visitor-first-name">Prénom</label><input id="visitor-first-name" name="first_name" required maxLength={100}/><label htmlFor="visitor-last-name">Nom</label><input id="visitor-last-name" name="last_name" required maxLength={100}/><button type="submit">Ajouter ce Visiteur</button></form>
  </section>
  </> : null}
  <section className="v2-org-empty"><h2>Liste des participants ({participants.length})</h2>
   {participants.length===0?<p>Aucun participant n’a encore été ajouté.</p>:<ul className="v2-org-list">{participants.map(item=><li className="v2-org-card" key={item.id}><div className="v2-org-card-top"><div><h3>{item.first_name} {item.last_name}</h3><p>{item.is_visitor?"Visiteur":"Compte Archer"}</p></div><span className="v2-org-status is-verified">{item.status==="present"?"Présent":item.status==="withdrawn"?"Retiré":"Participation terminée"}</span></div><form action={updateArcherTrainingParticipantStatusAction} className="v2-auth-form"><input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="participant_id" value={item.id}/><label htmlFor={`participant-status-${item.id}`}>Statut de participation</label><select id={`participant-status-${item.id}`} name="status" defaultValue={item.status}><option value="present">Présent</option><option value="completed">Participation terminée</option><option value="withdrawn">Retirer de la séance</option></select><button type="submit">Enregistrer le statut</button></form><form action={removeArcherTrainingParticipantAction}><input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="participant_id" value={item.id}/><button type="submit" className="v2-org-edit-link">Retirer de la séance</button></form></li>)}</ul>}
  </section>
  <section className="v2-org-empty"><h2>Fiches de marque ({scorecards.length})</h2>{scorecards.length===0?<p>Les fiches seront créées automatiquement dès qu’un parcours et un participant seront enregistrés.</p>:<ul className="v2-org-list">{scorecards.map(sheet=><li className="v2-org-card" key={sheet.id}><h3>{sheet.participant_first_name} {sheet.participant_last_name} — {sheet.course_name}</h3><p>{sheet.participant_is_visitor?"Visiteur":"Archer"} · {sheet.status==="in_progress"?"En cours":"Terminée"}</p><Link className="v2-org-edit-link" href={`/v2/archer/seances/${sessionId}/feuilles/${sheet.id}`}>Ouvrir la fiche de marque →</Link></li>)}</ul>}<p>Chaque participant reçoit une fiche distincte pour chaque parcours de la séance. L’ajout d’un participant ou d’un nouveau parcours déclenche automatiquement la création des fiches correspondantes.</p></section>
  <p className="text-sm text-slate-600">Cette liste reste gérée par le créateur de la séance. Elle ne donne aucun accès au journal personnel, aux notes ou aux autres entraînements des participants.</p>
 </section>;
}
export default function Page({params,searchParams}:{params:Promise<{sessionId:string}>;searchParams:Promise<Query>}){
 return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement…</section>}><Content params={params} searchParams={searchParams}/></Suspense></main>;
}
