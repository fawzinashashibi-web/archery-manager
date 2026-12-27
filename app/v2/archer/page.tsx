import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteArcherProfilePhotoAction, saveArcherProfileAction, saveArcherProfilePhotoAction, saveArcherVisibilityAction } from "./actions";
import { listMyOrganizations } from "@/lib/v2/organizations/organization-service";
import { listMyArcherEquipment } from "@/lib/v2/archer/equipment-service";
import { deleteArcherEquipmentAction, saveArcherEquipmentAction } from "./equipment-actions";
import { listMyArcherTrainingSessions } from "@/lib/v2/archer/training-service";
import { deleteArcherTrainingSessionAction, saveArcherTrainingResultAction, saveArcherTrainingSessionAction } from "./training-actions";
import { listMyArcherFederationLicenses } from "@/lib/v2/archer/federation-license-service";
import { deleteArcherFederationLicenseAction, saveArcherFederationLicenseAction } from "./federation-license-actions";

type ArcherProfile = {
  first_name: string;
  last_name: string;
  city: string | null;
  department: string | null;
  country: string;
  date_of_birth: string | null;
  public_identifier: string | null;
  profile_photo_path: string | null;
};

async function ArcherProfileContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; enregistre?: string; equipement?: string; visibilite?: string; supprime?: string; entrainement?: string; entrainement_supprime?: string; resultat?: string; erreur_resultat?: string; feuille?: string; licence?: string; licence_supprime?: string; photo?: string; photo_supprime?: string; erreur_photo?: string; erreur_suppression_photo?: string }>;
}) {
  await connection();
  const account = await requireCurrentAccount();
  const query = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_archer_profile");
  const { data: visibilityData, error: visibilityError } = await supabase.rpc("get_my_archer_profile_visibility");
  const organizations = await listMyOrganizations(supabase);
  const equipment = await listMyArcherEquipment(supabase);
  const trainingSessions = await listMyArcherTrainingSessions(supabase);
  const federationLicenses = await listMyArcherFederationLicenses(supabase);
  if (error || !data || typeof data !== "object" || Array.isArray(data) || visibilityError || !visibilityData || typeof visibilityData !== "object" || Array.isArray(visibilityData)) {
    throw new Error("Impossible de charger le profil Archer.");
  }

  const profile = data as ArcherProfile;
  const { data: ownPhoto } = profile.profile_photo_path
    ? await supabase.storage.from("archer-profile-photos").createSignedUrl(profile.profile_photo_path, 300)
    : { data: null };
  const visibilityPreferences = visibilityData as Record<string, unknown>;
  const isVisibilityEnabled = (field: string, audience: string) => {
    const saved = visibilityPreferences[field];
    if (Array.isArray(saved)) return saved.includes(audience);
    return ["first_name", "last_name", "city"].includes(field) &&
      ["public", "other_archers"].includes(audience);
  };

  return (
    <section className="v2-auth-card v2-account-card" aria-labelledby="v2-archer-title">
      <Link className="v2-auth-brand" href="/v2">← Accueil Archery Manager</Link>
      <p className="v2-eyebrow">ESPACE ARCHER · PROFIL PERSONNEL</p>
      <h1 id="v2-archer-title">Mon profil Archer</h1>
      <Link className="v2-account-org-link" href="/v2/compte/securite">Sécurité du compte · Modifier mon mot de passe <span aria-hidden="true">→</span></Link>
      <p className="v2-auth-intro">
        Vous gérez votre profil personnel. Votre prénom, votre nom et votre ville constituent une carte publique par défaut afin que les autres utilisateurs puissent vous retrouver et vous contacter par la messagerie interne. Votre adresse e-mail n’est jamais affichée publiquement.
      </p>
      {query.enregistre === "1" ? <p className="v2-auth-success" role="status">Votre profil a été enregistré.</p> : null}
      {query.visibilite === "1" ? <p className="v2-auth-success" role="status">Vos préférences de visibilité ont été enregistrées.</p> : null}
      {query.erreur === "visibilite" ? <p className="v2-auth-error" role="alert">Les préférences de visibilité n’ont pas pu être enregistrées.</p> : null}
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
      {query.licence === "1" ? <p className="v2-auth-success" role="status">La licence fédérale a été enregistrée.</p> : null}
      {query.licence_supprime === "1" ? <p className="v2-auth-success" role="status">La licence fédérale a été supprimée.</p> : null}
      {query.erreur === "licence" ? <p className="v2-auth-error" role="alert">La licence n’a pas pu être enregistrée ou supprimée. Vérifiez les informations saisies.</p> : null}\n      {query.photo === "1" ? <p className="v2-auth-success" role="status">Votre photo de profil a été enregistrée.</p> : null}\n      {query.photo_supprime === "1" ? <p className="v2-auth-success" role="status">Votre photo de profil a été supprimée.</p> : null}\n      {query.erreur === "photo" ? <p className="v2-auth-error" role="alert">La photo n’a pas pu être enregistrée. Choisissez une image JPEG, PNG ou WebP de 5 Mo maximum.</p> : null}\n      {query.erreur === "suppression_photo" ? <p className="v2-auth-error" role="alert">La photo n’a plus été associée à votre profil, mais son fichier n’a pas pu être supprimé. Réessayez ultérieurement.</p> : null}
      {query.erreur === "feuille" ? <p className="v2-auth-error" role="alert">La flèche n’a pas pu être enregistrée. Vérifiez la cible, le numéro de flèche et le résultat.</p> : null}

      <dl className="v2-account-details">
        <div><dt>Adresse de connexion</dt><dd>{account.email ?? "Non renseignée"}</dd></div>
        <div><dt>Identifiant Archer</dt><dd>{profile.public_identifier ?? "Attribué à l’enregistrement du profil"}</dd></div>
      </dl>

      <section className="v2-org-empty" aria-labelledby="archer-photo-title">
        <h2 id="archer-photo-title">Ma photo de profil</h2>
        <p>Votre photo est privée par défaut. Elle est accessible aux responsables habilités de vos Organisations d’affiliation pour la gestion de l’adhésion. Vous pouvez autoriser son affichage public ou aux autres archers dans les préférences de confidentialité ci-dessous.</p>
        <form action={saveArcherProfilePhotoAction} encType="multipart/form-data" className="v2-auth-form">
          <label htmlFor="archer-profile-photo">Choisir une photo (JPEG, PNG ou WebP, 5 Mo maximum)</label>
          <input id="archer-profile-photo" name="profile_photo" type="file" accept="image/jpeg,image/png,image/webp" required />
          <button type="submit">Enregistrer ma photo</button>
        </form>
        {ownPhoto?.signedUrl ? <img src={ownPhoto.signedUrl} alt="Votre photo de profil" width={160} height={160} className="rounded-lg object-cover" /> : null}
        {profile.profile_photo_path ? <form action={deleteArcherProfilePhotoAction} className="v2-auth-form">
          <p>Une photo est actuellement associée à votre profil.</p>
          <button type="submit" className="v2-auth-secondary">Supprimer ma photo</button>
        </form> : <p>Aucune photo de profil enregistrée.</p>}
      </section>

      <form action={saveArcherProfileAction} className="v2-auth-form">
        <label htmlFor="archer-first-name">Prénom</label>
        <input id="archer-first-name" name="first_name" type="text" minLength={1} maxLength={100} defaultValue={profile.first_name} autoComplete="given-name" required />
        <label htmlFor="archer-last-name">Nom</label>
        <input id="archer-last-name" name="last_name" type="text" minLength={1} maxLength={100} defaultValue={profile.last_name} autoComplete="family-name" required />
        <label htmlFor="archer-date-of-birth">Date de naissance (nécessaire pour les catégories de compétition)</label>
        <input id="archer-date-of-birth" name="date_of_birth" type="date" max={new Date().toISOString().slice(0, 10)} defaultValue={profile.date_of_birth ?? ""} autoComplete="bday" />
        <p className="text-sm">Cette information reste privée vis-à-vis du public et des autres archers. Vos Organisations d’affiliation peuvent la consulter pour la gestion de votre adhésion et elle sera demandée ou confirmée lors de votre inscription à une compétition officielle ou amicale afin de déterminer votre catégorie de tir.</p>
        <label htmlFor="archer-city">Ville (facultatif)</label>
        <input id="archer-city" name="city" type="text" maxLength={120} defaultValue={profile.city ?? ""} autoComplete="address-level2" />
        <label htmlFor="archer-department">Département (facultatif)</label>
        <input id="archer-department" name="department" type="text" maxLength={120} defaultValue={profile.department ?? ""} />
        <label htmlFor="archer-country">Pays</label>
        <input id="archer-country" name="country" type="text" minLength={2} maxLength={100} defaultValue={profile.country || "France"} autoComplete="country-name" required />
        <button type="submit">Enregistrer mon profil <span aria-hidden="true">→</span></button>
      </form>

      <section className="v2-org-empty" aria-labelledby="archer-visibility-title">
        <h2 id="archer-visibility-title">Confidentialité de mon profil</h2>
        <p>Par défaut, votre prénom, votre nom et votre ville sont visibles publiquement pour permettre votre recherche et votre prise de contact par messagerie interne. Vous pouvez désactiver séparément ces affichages. Votre adresse e-mail reste confidentielle et n’est jamais publiée. Ces réglages ne donnent aucun accès à vos entraînements ni à votre équipement.</p>
        <form action={saveArcherVisibilityAction} className="v2-auth-form">
          {([
            ["first_name", "Prénom"],
            ["last_name", "Nom"],
            ["city", "Ville"],
            ["department", "Département"],
            ["country", "Pays"],
            ["birth_date", "Date de naissance / âge"],
            ["profile_photo", "Photo de profil"],
            ["license_numbers", "Numéros de licences fédérales"],
          ] as const).map(([field, label]) => (
            <fieldset key={field} className="v2-org-card">
              <legend>{label}</legend>
              <label className="flex items-center gap-2">
                <input type="checkbox" name={"visibility_" + field} value="public" defaultChecked={isVisibilityEnabled(field, "public")} />
                Visible par les visiteurs
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" name={"visibility_" + field} value="other_archers" defaultChecked={isVisibilityEnabled(field, "other_archers")} />
                Visible par les autres archers
              </label>
            </fieldset>
          ))}
          <div className="v2-org-card">
            <h3>Adresse e-mail de contact</h3>
            <p>Votre e-mail reste invisible au public et aux autres archers. Il est accessible à chacune de vos Organisations d’affiliation pour la gestion de votre adhésion ; ce partage ne nécessite pas d’option d’affichage publique.</p>
          </div>
          <div className="v2-org-card">
            <h3>Photo, date de naissance et licences fédérales</h3>
            <p>Ces informations restent privées par défaut vis-à-vis du public et des autres archers. Vos Organisations d’affiliation doivent pouvoir les consulter pour la gestion de l’adhésion. Vous pouvez autoriser séparément leur affichage public ou aux autres archers avec les cases ci-dessus.</p>
            <p>Les numéros de licences sont associés à la fédération concernée. Lors d’une inscription à une compétition officielle ou amicale, les informations utiles sont demandées ou confirmées pour déterminer votre catégorie de tir.</p>
          </div>
          <p className="text-sm">L’adresse postale, les contacts d’urgence, le matériel et les données d’entraînement ne sont pas publiés par ces réglages.</p>
          <button type="submit">Enregistrer mes préférences de confidentialité</button>
        </form>
      </section>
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
      <section className="v2-org-empty" aria-labelledby="archer-federation-licenses-title">
        <h2 id="archer-federation-licenses-title">Mes licences fédérales</h2>
        <p>Renseignez les numéros de licence des fédérations auxquelles vous êtes affilié. Ils restent privés vis-à-vis du public et des autres archers, sauf autorisation explicite dans vos préférences de confidentialité. Les responsables habilités de chacune de vos Organisations d’affiliation peuvent les consulter pour la gestion de votre adhésion.</p>
        {federationLicenses.length === 0 ? <p>Aucune licence fédérale enregistrée.</p> : <ul className="v2-org-list">
          {federationLicenses.map((license) => <li className="v2-org-card" key={license.licenseId}>
            <h3>{license.federationName}</h3>
            <p>Numéro : {license.licenseNumber}</p>
            {license.season ? <p>Saison : {license.season}</p> : null}
            <p>Statut : {license.status === "active" ? "Active" : license.status === "expired" ? "Expirée" : "Inactive"}</p>
            <details>
              <summary>Modifier cette licence</summary>
              <form action={saveArcherFederationLicenseAction} className="v2-auth-form">
                <input type="hidden" name="license_id" value={license.licenseId}/>
                <label htmlFor={"license-federation-" + license.licenseId}>Fédération</label>
                <input id={"license-federation-" + license.licenseId} name="federation_name" maxLength={160} defaultValue={license.federationName} required/>
                <label htmlFor={"license-number-" + license.licenseId}>Numéro de licence</label>
                <input id={"license-number-" + license.licenseId} name="license_number" maxLength={100} defaultValue={license.licenseNumber} required/>
                <label htmlFor={"license-season-" + license.licenseId}>Saison (facultatif)</label>
                <input id={"license-season-" + license.licenseId} name="season" maxLength={40} defaultValue={license.season ?? ""}/>
                <label htmlFor={"license-status-" + license.licenseId}>Statut</label>
                <select id={"license-status-" + license.licenseId} name="status" defaultValue={license.status}>
                  <option value="active">Active</option><option value="inactive">Inactive</option><option value="expired">Expirée</option>
                </select>
                <button type="submit">Enregistrer</button>
              </form>
            </details>
            <form action={deleteArcherFederationLicenseAction}>
              <input type="hidden" name="license_id" value={license.licenseId}/>
              <button type="submit" className="v2-auth-secondary">Supprimer cette licence</button>
            </form>
          </li>)}
        </ul>}
        <form action={saveArcherFederationLicenseAction} className="v2-auth-form">
          <h3>Ajouter une licence fédérale</h3>
          <label htmlFor="archer-license-federation">Fédération</label>
          <input id="archer-license-federation" name="federation_name" maxLength={160} required placeholder="Nom de la fédération"/>
          <label htmlFor="archer-license-number">Numéro de licence</label>
          <input id="archer-license-number" name="license_number" maxLength={100} required/>
          <label htmlFor="archer-license-season">Saison (facultatif)</label>
          <input id="archer-license-season" name="season" maxLength={40} placeholder="Ex. 2026-2027"/>
          <input type="hidden" name="status" value="active"/>
          <button type="submit">Ajouter cette licence</button>
        </form>
      </section>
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
                <div className="v2-org-card">
                  <h4>Parcours et cibles</h4>
                  <p>La composition des parcours est propre à cette séance et sera figée dans son instantané.</p>
                  <Link className="v2-org-edit-link" href={`/v2/archer/seances/${session.id}/parcours`}>Consulter les parcours de cette séance <span aria-hidden="true">→</span></Link>
                </div>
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
