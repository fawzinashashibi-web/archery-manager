import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listMyArcherTrainingSessions } from "@/lib/v2/archer/training-service";
import { deleteArcherTrainingSessionAction, saveArcherTrainingResultAction, saveArcherTrainingSessionAction } from "../training-actions";

async function ArcherResultsContent({ searchParams }: { searchParams: Promise<{ entrainement?: string; entrainement_supprime?: string; resultat?: string; erreur?: string; feuille?: string }> }) {
  await connection();
  await requireCurrentAccount();
  const query = await searchParams;
  const supabase = await createClient();
  const trainingSessions = await listMyArcherTrainingSessions(supabase);

  return (
    <section className="v2-auth-card v2-account-card" aria-labelledby="archer-results-title">
      <Link className="v2-auth-brand" href="/v2/archer/activites/entrainements">← Retour aux entraînements</Link>
      <p className="v2-eyebrow">ESPACE ARCHER · SUIVI SPORTIF</p>
      <h1 id="archer-results-title">Journal des entraînements</h1>
      <p className="v2-auth-intro">Retrouvez l’historique de vos entraînements passés et de ceux qui sont en cours. Vos fiches et résultats personnels restent privés et ne sont pas consultables par les responsables de votre Organisation.</p>
      {query.entrainement === "1" ? <p className="v2-auth-success" role="status">La séance a été enregistrée.</p> : null}
      {query.entrainement_supprime === "1" ? <p className="v2-auth-success" role="status">La séance a été supprimée.</p> : null}
      {query.resultat === "1" ? <p className="v2-auth-success" role="status">Le résultat de la séance a été enregistré.</p> : null}
      {query.erreur === "entrainement" ? <p className="v2-auth-error" role="alert">L’opération sur votre journal d’entraînement a échoué. Vérifiez les informations et réessayez.</p> : null}
      {query.erreur === "resultat" ? <p className="v2-auth-error" role="alert">Le résultat n’a pas pu être enregistré. Vérifiez les valeurs saisies.</p> : null}
      {query.feuille === "1" ? <p className="v2-auth-success" role="status">La feuille de marque a été mise à jour.</p> : null}
            <section className="v2-org-empty" aria-labelledby="archer-training-title">
        <h2 id="archer-training-title">Mon journal d’entraînement</h2>
        <p>Ce journal est strictement personnel. Il ne figure pas dans le calendrier de l’Organisation et ses responsables ne peuvent pas le consulter.</p>
        <div className="v2-org-card" aria-label="Synthèse de mes résultats">
          <h3>Mes résultats</h3>
          <p>{trainingSessions.length} séance(s) enregistrée(s), dont {trainingSessions.filter((session)=>session.score_total!==null).length} avec un résultat.</p>
          <p>{trainingSessions.filter((session)=>session.score_total!==null).length>0
            ? `Total : ${trainingSessions.reduce((sum,session)=>sum+(session.score_total??0),0)} points · Moyenne : ${Math.round(trainingSessions.reduce((sum,session)=>sum+(session.score_total??0),0)/trainingSessions.filter((session)=>session.score_total!==null).length)} points par séance`
            : "Aucun résultat chiffré enregistré pour le moment."}</p>
          <p className="text-sm">Ces statistiques sont calculées uniquement à partir des résultats que vous saisissez ici. Elles ne constituent pas encore une analyse détaillée flèche par flèche.</p>
        </div>
        <h3>Mes séances ({trainingSessions.length})</h3>
        {trainingSessions.length===0 ? <p>Aucune séance enregistrée pour le moment.</p> : (
          <ul className="v2-org-list">
            {trainingSessions.map((session)=>(
              <li className="v2-org-card" key={session.id}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <h3>{session.title}</h3>
                    <p>{new Intl.DateTimeFormat("fr-FR",{dateStyle:"long",timeZone:"UTC"}).format(new Date(session.training_date+"T12:00:00Z"))}{session.planned_start_at ? " · Début prévu à " + session.planned_start_at.slice(11,16) : ""}</p>
                  </div>
                  <form action={deleteArcherTrainingSessionAction} className="shrink-0">
                    <input type="hidden" name="session_id" value={session.id}/>
                    <button type="submit" className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50">Supprimer</button>
                  </form>
                </div>
                {session.planned_end_at ? <p>Fin prévue : {session.planned_end_at.slice(11,16)}</p> : null}
                {session.location ? <p>Lieu : {session.location}</p> : null}
                {session.duration_minutes ? <p>Durée : {session.duration_minutes} min</p> : null}
                {session.notes ? <p>{session.notes}</p> : null}
                {session.score_total!==null ? <p className="font-semibold">Résultat : {session.score_total} points
                  {session.spot_count!==null ? ` · ${session.spot_count} spot(s)` : ""}
                  {session.targets_shot!==null ? ` · ${session.targets_shot} cible(s)` : ""}
                  {session.arrows_shot!==null ? ` · ${session.arrows_shot} flèche(s)` : ""}
                </p> : <p className="text-sm">Aucun résultat chiffré pour cette séance.</p>}
                <div className="v2-org-card">
                  <h4>Parcours et cibles</h4>
                  <p>La composition des parcours est propre à cette séance et sera figée dans son instantané.</p>
                  <Link className="v2-org-edit-link" href={`/v2/archer/seances/${session.id}/parcours`}>Consulter les parcours de cette séance <span aria-hidden="true">→</span></Link>
                </div>
                <details>
                  <summary>Modifier cette séance</summary>
                  <form action={saveArcherTrainingSessionAction} className="v2-auth-form">
                    <input type="hidden" name="session_id" value={session.id}/>
                    <label htmlFor={"training-mode-"+session.id}>Type d’entraînement</label>
                    <select id={"training-mode-"+session.id} name="training_mode" defaultValue={session.training_mode}><option value="individual">Entraînement individuel</option><option value="collective">Entraînement collectif</option></select>
                    <label htmlFor={"training-start-"+session.id}>Date et heure de début</label>
                    <input id={"training-start-"+session.id} name="starts_at" type="datetime-local" defaultValue={session.planned_start_at?.slice(0,16)??(session.training_date+"T00:00")} required/>
                    <label htmlFor={"training-end-"+session.id}>Date et heure de fin prévue (facultatif)</label>
                    <input id={"training-end-"+session.id} name="ends_at" type="datetime-local" defaultValue={session.planned_end_at?.slice(0,16)??""}/>
                    <label htmlFor={"training-title-"+session.id}>Intitulé</label>
                    <input id={"training-title-"+session.id} name="title" minLength={2} maxLength={160} defaultValue={session.title} required/>
                    <label htmlFor={"training-location-"+session.id}>Lieu</label>
                    <input id={"training-location-"+session.id} name="location" maxLength={240} defaultValue={session.location??""}/>
                    <label htmlFor={"training-duration-"+session.id}>Durée en minutes</label>
                    <input id={"training-duration-"+session.id} name="duration_minutes" type="number" min={1} max={1440} defaultValue={session.duration_minutes??""}/>
                    <label htmlFor={"training-notes-"+session.id}>Notes personnelles</label>
                    <textarea id={"training-notes-"+session.id} name="notes" maxLength={4000} rows={3} defaultValue={session.notes}/>
                    <button type="submit">Enregistrer les modifications</button>
                  </form>
                  <form action={saveArcherTrainingResultAction} className="v2-auth-form">
                    <h4>Résultat de la séance</h4>
                    <input type="hidden" name="session_id" value={session.id}/>
                    <label htmlFor={"training-score-"+session.id}>Score total en points (laisser vide pour effacer)</label>
                    <input id={"training-score-"+session.id} name="score_total" type="number" min={0} max={100000} defaultValue={session.score_total??""}/>
                    <label htmlFor={"training-spots-"+session.id}>Spots (facultatif)</label>
                    <input id={"training-spots-"+session.id} name="spot_count" type="number" min={0} max={10000} defaultValue={session.spot_count??""}/>
                    <label htmlFor={"training-targets-"+session.id}>Cibles tirées (facultatif)</label>
                    <input id={"training-targets-"+session.id} name="targets_shot" type="number" min={1} max={1000} defaultValue={session.targets_shot??""}/>
                    <label htmlFor={"training-arrows-"+session.id}>Flèches tirées (facultatif)</label>
                    <input id={"training-arrows-"+session.id} name="arrows_shot" type="number" min={1} max={10000} defaultValue={session.arrows_shot??""}/>
                    <button type="submit">Enregistrer le résultat</button>
                  </form>

                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Link className="v2-auth-brand" href="/v2/archer/activites/entrainements">← Retour aux entraînements</Link>
    </section>
  );
}

export default function ArcherResultsPage({ searchParams }: { searchParams: Promise<{ entrainement?: string; entrainement_supprime?: string; resultat?: string; erreur?: string; feuille?: string }> }) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de vos résultats…</section>}>
        <ArcherResultsContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
