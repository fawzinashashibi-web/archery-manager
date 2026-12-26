import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { saveArcherProfileAction } from "./actions";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { listMyArcherEquipment } from "@/lib/v2/archer/equipment-service";
import { deleteArcherEquipmentAction, saveArcherEquipmentAction } from "./equipment-actions";
import { listMyArcherTrainingScorecard, listMyArcherTrainingSessions } from "@/lib/v2/archer/training-service";
import { deleteArcherTrainingScorecardShotAction, deleteArcherTrainingSessionAction, saveArcherTrainingResultAction, saveArcherTrainingScorecardShotAction, saveArcherTrainingSessionAction } from "./training-actions";

type ArcherProfile = {
  first_name: string;
  last_name: string;
  city: string | null;
  department: string | null;
  country: string;
};

async function ArcherProfileContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; enregistre?: string; equipement?: string; supprime?: string; entrainement?: string; entrainement_supprime?: string; resultat?: string; erreur_resultat?: string; feuille?: string }>;
}) {
  const account = await requireCurrentAccount();
  const query = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_archer_profile");
  const organizations = await listMyOrganizations(supabase);
  const equipment = await listMyArcherEquipment(supabase);
  const trainingSessions = await listMyArcherTrainingSessions(supabase);
  const scorecards = await Promise.all(trainingSessions.map(async (session) => ({
    sessionId: session.id,
    shots: await listMyArcherTrainingScorecard(supabase, session.id),
  })));
  const scorecardsBySession = new Map(scorecards.map((item) => [item.sessionId, item.shots]));

  if (error || !data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("Impossible de charger le profil Archer.");
  }

  const profile = data as ArcherProfile;

  return (
    <section className="v2-auth-card v2-account-card" aria-labelledby="v2-archer-title">
      <Link className="v2-auth-brand" href="/v2">← Accueil Archery Manager</Link>
      <p className="v2-eyebrow">ESPACE ARCHER · PROFIL PERSONNEL</p>
      <h1 id="v2-archer-title">Mon profil Archer</h1>
      <p className="v2-auth-intro">
        Ce profil est privé et modifiable uniquement par vous. Il est distinct de votre compte de connexion et de vos adhésions aux Organisations.
      </p>
      {query.enregistre === "1" ? <p className="v2-auth-success" role="status">Votre profil a été enregistré.</p> : null}
      {query.erreur === "profil" ? <p className="v2-auth-error" role="alert">Le profil n’a pas pu être enregistré. Vérifiez les champs et réessayez.</p> : null}
      {query.equipement === "1" ? <p className="v2-auth-success" role="status">Le matériel a été enregistré.</p> : null}
      {query.supprime === "1" ? <p className="v2-auth-success" role="status">Le matériel a été supprimé.</p> : null}
      {query.erreur === "equipement" ? <p className="v2-auth-error" role="alert">L’opération sur le matériel a échoué. Vérifiez les informations et réessayez.</p> : null}
      {query.entrainement === "1" ? <p className="v2-auth-success" role="status">La séance a été enregistrée.</p> : null}
      {query.entrainement_supprime === "1" ? <p className="v2-auth-success" role="status">La séance a été supprimée.</p> : null}
      {query.erreur === "entrainement" ? <p className="v2-auth-error" role="alert">L’opération sur votre journal d’entraînement a échoué. Vérifiez les informations et réessayez.</p> : null}
      {query.resultat === "1" ? <p className="v2-auth-success" role="status">Le résultat de la séance a été enregistré.</p> : null}
      {query.erreur === "resultat" ? <p className="v2-auth-error" role="alert">Le résultat n’a pas pu être enregistré. Vérifiez les valeurs saisies.</p> : null}
      {query.feuille === "1" ? <p className="v2-auth-success" role="status">La feuille de marque a été mise à jour.</p> : null}
      {query.erreur === "feuille" ? <p className="v2-auth-error" role="alert">La flèche n’a pas pu être enregistrée. Vérifiez la cible, le numéro de flèche et le résultat.</p> : null}

      <dl className="v2-account-details">
        <div><dt>Adresse de connexion</dt><dd>{account.email ?? "Non renseignée"}</dd></div>
        <div><dt>Identifiant personnel</dt><dd>{account.id}</dd></div>
      </dl>

      <form action={saveArcherProfileAction} className="v2-auth-form">
        <label htmlFor="archer-first-name">Prénom</label>
        <input id="archer-first-name" name="first_name" type="text" minLength={1} maxLength={100} defaultValue={profile.first_name} autoComplete="given-name" required />
        <label htmlFor="archer-last-name">Nom</label>
        <input id="archer-last-name" name="last_name" type="text" minLength={1} maxLength={100} defaultValue={profile.last_name} autoComplete="family-name" required />
        <label htmlFor="archer-city">Ville (facultatif)</label>
        <input id="archer-city" name="city" type="text" maxLength={120} defaultValue={profile.city ?? ""} autoComplete="address-level2" />
        <label htmlFor="archer-department">Département (facultatif)</label>
        <input id="archer-department" name="department" type="text" maxLength={120} defaultValue={profile.department ?? ""} />
        <label htmlFor="archer-country">Pays</label>
        <input id="archer-country" name="country" type="text" minLength={2} maxLength={100} defaultValue={profile.country || "France"} autoComplete="country-name" required />
        <button type="submit">Enregistrer mon profil <span aria-hidden="true">→</span></button>
      </form>

      <div className="v2-org-empty">
        <h2>Mes affiliations</h2>
        {organizations.length === 0 ? (
          <p>Votre compte ne possède actuellement aucune adhésion active avec accès à un espace Organisation.</p>
        ) : (
          <ul className="v2-org-list">
            {organizations.map((organization) => (
              <li className="v2-org-card" key={organization.organizationId}>
                <h3>{organization.displayName}</h3>
                {organization.legalName ? <p>{organization.legalName}</p> : null}
                <p>{organization.verificationStatus === "verified" ? "Organisation vérifiée" : "Organisation non encore vérifiée"}</p>
                <p>{organization.responsibilities.length > 0 ? `Responsabilités : ${organization.responsibilities.join(", ")}` : "Membre de l’Organisation"}</p>
              </li>
            ))}
          </ul>
        )}
        <Link className="v2-org-edit-link" href="/v2/compte/adhesions">Consulter mes demandes d’adhésion <span aria-hidden="true">→</span></Link>
      </div>
      <section className="v2-org-empty" aria-labelledby="archer-equipment-title">
        <h2 id="archer-equipment-title">Mon équipement</h2>
        <p>Inventaire personnel privé : seuls vous pouvez consulter et gérer ces éléments.</p>
        {equipment.length ? (
          <ul className="v2-org-list">
            {equipment.map((item) => (
              <li className="v2-org-card" key={item.id}>
                <h3>{item.item_type === "bow" ? "Arc" : "Jeu de flèches"} — {item.label}</h3>
                <form action={saveArcherEquipmentAction} className="v2-auth-form">
                  <input type="hidden" name="item_type" value={item.item_type} />
                  <input type="hidden" name="item_id" value={item.id} />
                  <label htmlFor={`equipment-label-${item.id}`}>Nom</label>
                  <input id={`equipment-label-${item.id}`} name="label" maxLength={120} defaultValue={item.label} required />
                  <label htmlFor={`equipment-brand-${item.id}`}>Marque</label>
                  <input id={`equipment-brand-${item.id}`} name="brand" maxLength={100} defaultValue={typeof item.details.brand === "string" ? item.details.brand : ""} />
                  <label htmlFor={`equipment-model-${item.id}`}>Modèle</label>
                  <input id={`equipment-model-${item.id}`} name="model" maxLength={100} defaultValue={typeof item.details.model === "string" ? item.details.model : ""} />
                  <label htmlFor={`equipment-notes-${item.id}`}>Notes</label>
                  <textarea id={`equipment-notes-${item.id}`} name="notes" maxLength={2000} rows={2} defaultValue={typeof item.details.notes === "string" ? item.details.notes : ""} />
                  <button type="submit">Enregistrer les modifications</button>
                </form>
                <form action={deleteArcherEquipmentAction}>
                  <input type="hidden" name="item_id" value={item.id} />
                  <button type="submit" aria-label={`Supprimer ${item.label}`}>Supprimer cet équipement</button>
                </form>
              </li>
            ))}
          </ul>
        ) : <p>Aucun équipement enregistré pour le moment.</p>}
        <form action={saveArcherEquipmentAction} className="v2-auth-form">
          <h3>Ajouter un arc</h3>
          <input type="hidden" name="item_type" value="bow" />
          <label htmlFor="archer-bow-label">Nom de l’arc</label>
          <input id="archer-bow-label" name="label" maxLength={120} required placeholder="Ex. Arc à poulies principal" />
          <label htmlFor="archer-bow-brand">Marque (facultatif)</label>
          <input id="archer-bow-brand" name="brand" maxLength={100} />
          <label htmlFor="archer-bow-model">Modèle (facultatif)</label>
          <input id="archer-bow-model" name="model" maxLength={100} />
          <label htmlFor="archer-bow-notes">Notes (facultatif)</label>
          <textarea id="archer-bow-notes" name="notes" maxLength={2000} rows={2} />
          <button type="submit">Ajouter cet arc</button>
        </form>
        <form action={saveArcherEquipmentAction} className="v2-auth-form">
          <h3>Ajouter un jeu de flèches</h3>
          <input type="hidden" name="item_type" value="arrow_set" />
          <label htmlFor="archer-arrow-label">Nom du jeu</label>
          <input id="archer-arrow-label" name="label" maxLength={120} required placeholder="Ex. Flèches parcours" />
          <label htmlFor="archer-arrow-brand">Marque (facultatif)</label>
          <input id="archer-arrow-brand" name="brand" maxLength={100} />
          <label htmlFor="archer-arrow-model">Modèle (facultatif)</label>
          <input id="archer-arrow-model" name="model" maxLength={100} />
          <label htmlFor="archer-arrow-notes">Caractéristiques et notes</label>
          <textarea id="archer-arrow-notes" name="notes" maxLength={2000} rows={2} />
          <button type="submit">Ajouter ce jeu de flèches</button>
        </form>
      </section>
      <section className="v2-org-empty" aria-labelledby="archer-training-title">
        <h2 id="archer-training-title">Mon journal d’entraînement</h2>
        <p>Ce journal est strictement personnel. Il ne figure pas dans le calendrier de l’Organisation et ses responsables ne peuvent pas le consulter.</p>
        <form action={saveArcherTrainingSessionAction} className="v2-auth-form">
          <h3>Ajouter une séance</h3>
          <label htmlFor="archer-training-date">Date</label>
          <input id="archer-training-date" name="training_date" type="date" required />
          <label htmlFor="archer-training-title-input">Intitulé</label>
          <input id="archer-training-title-input" name="title" minLength={2} maxLength={160} required placeholder="Ex. Travail de groupement" />
          <label htmlFor="archer-training-location">Lieu (facultatif)</label>
          <input id="archer-training-location" name="location" maxLength={240} placeholder="Terrain, parcours…" />
          <label htmlFor="archer-training-duration">Durée en minutes (facultatif)</label>
          <input id="archer-training-duration" name="duration_minutes" type="number" min={1} max={1440} />
          <label htmlFor="archer-training-notes">Notes personnelles (facultatif)</label>
          <textarea id="archer-training-notes" name="notes" maxLength={4000} rows={3} />
          <button type="submit">Enregistrer la séance</button>
        </form>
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
                <h3>{session.title}</h3>
                <p>{new Intl.DateTimeFormat("fr-FR",{dateStyle:"long",timeZone:"UTC"}).format(new Date(session.training_date+"T12:00:00Z"))}</p>
                {session.location ? <p>Lieu : {session.location}</p> : null}
                {session.duration_minutes ? <p>Durée : {session.duration_minutes} min</p> : null}
                {session.notes ? <p>{session.notes}</p> : null}
                {session.score_total!==null ? <p className="font-semibold">Résultat : {session.score_total} points
                  {session.spot_count!==null ? ` · ${session.spot_count} spot(s)` : ""}
                  {session.targets_shot!==null ? ` · ${session.targets_shot} cible(s)` : ""}
                  {session.arrows_shot!==null ? ` · ${session.arrows_shot} flèche(s)` : ""}
                </p> : <p className="text-sm">Aucun résultat chiffré pour cette séance.</p>}
                <details>
                  <summary>Feuille de marque personnelle</summary>
                  <p>Enregistrez chaque flèche séparément. Pour une flèche touchée, indiquez la zone et les points attribués par le règlement applicable. Les points sont saisis manuellement à ce stade ; aucun règlement n’est présumé.</p>
                  <form action={saveArcherTrainingScorecardShotAction} className="v2-auth-form">
                    <input type="hidden" name="session_id" value={session.id}/>
                    <label htmlFor={"scorecard-target-"+session.id}>Numéro de cible</label>
                    <input id={"scorecard-target-"+session.id} name="target_number" type="number" min={1} max={1000} defaultValue={1} required/>
                    <label htmlFor={"scorecard-arrow-"+session.id}>Numéro de flèche</label>
                    <input id={"scorecard-arrow-"+session.id} name="shot_number" type="number" min={1} max={20} defaultValue={1} required/>
                    <label htmlFor={"scorecard-result-"+session.id}>Résultat</label>
                    <select id={"scorecard-result-"+session.id} name="result" defaultValue="hit">
                      <option value="hit">Touché</option>
                      <option value="miss">Manqué</option>
                      <option value="not_shot">Non tirée</option>
                    </select>
                    <label htmlFor={"scorecard-zone-"+session.id}>Zone touchée (ex. Kill, Wound)</label>
                    <input id={"scorecard-zone-"+session.id} name="zone_code" maxLength={40} defaultValue="KILL"/>
                    <label htmlFor={"scorecard-points-"+session.id}>Points attribués</label>
                    <input id={"scorecard-points-"+session.id} name="points" type="number" min={0} max={100} defaultValue={20}/>
                    <label><input type="checkbox" name="is_spot"/> Spot (comptage séparé)</label>
                    <button type="submit">Enregistrer cette flèche</button>
                  </form>
                  {(() => {
                    const marks = scorecardsBySession.get(session.id) ?? [];
                    return marks.length ? (
                      <ul className="v2-org-list">
                        {marks.map((mark) => (
                          <li className="v2-org-card" key={mark.id}>
                            <p>{"Cible "+mark.target_number+" · Flèche "+mark.shot_number+" · "+(mark.result === "hit" ? String(mark.zone_code)+" · "+mark.points+" points"+(mark.is_spot ? " · Spot" : "") : mark.result === "miss" ? "Manquée" : "Non tirée")}</p>
                            <form action={deleteArcherTrainingScorecardShotAction}>
                              <input type="hidden" name="shot_id" value={mark.id}/>
                              <button type="submit" className="v2-auth-secondary">Supprimer cette flèche</button>
                            </form>
                          </li>
                        ))}
                      </ul>
                    ) : <p>Aucune flèche saisie pour cette séance.</p>;
                  })()}
                </details>
                <details>
                  <summary>Modifier cette séance</summary>
                  <form action={saveArcherTrainingSessionAction} className="v2-auth-form">
                    <input type="hidden" name="session_id" value={session.id}/>
                    <label htmlFor={"training-date-"+session.id}>Date</label>
                    <input id={"training-date-"+session.id} name="training_date" type="date" defaultValue={session.training_date} required/>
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
                  <form action={deleteArcherTrainingSessionAction}>
                    <input type="hidden" name="session_id" value={session.id}/>
                    <button type="submit" className="v2-auth-secondary">Supprimer cette séance</button>
                  </form>
                </details>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Link className="v2-auth-brand" href="/v2/compte">← Retour à mon compte</Link>
    </section>
  );
}

export default function ArcherPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; enregistre?: string; equipement?: string; supprime?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de votre espace Archer…</section>}>
        <ArcherProfileContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
