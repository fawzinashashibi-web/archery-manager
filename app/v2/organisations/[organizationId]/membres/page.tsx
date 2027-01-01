import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { canEndOrganizationMembership, listOrganizationMembersForPresident } from "@/lib/v2/organizations/member-admin-service";
import { listOrganizationMembershipHistory } from "@/lib/v2/organizations/membership-history-service";
import { getOrganizationMemberPrivateProfile } from "@/lib/v2/organizations/member-private-profile-service";
import { endOrganizationMembershipByPresidentAction, resignFromOrganizationAction } from "./actions";
import { getParisDateInputValue } from "@/lib/v2/organizations/date-utils";
import { LocalOrganizationMemberRecords } from "./local-member-records";
async function MembersContent({ params, searchParams }: { params: Promise<{ organizationId: string }>; searchParams: Promise<{ erreur?: string; retire?: string; local?: string; q?: string; depuis?: string; jusqua?: string }> }) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const { erreur, retire, local, q = "", depuis = "", jusqua = "" } = await searchParams;
  const supabase = await createClient();
  const members = await listOrganizationMembersForPresident(supabase, organizationId);
  const normalizedQuery = q.trim().toLocaleLowerCase("fr-FR");
  const filteredMembers = members.filter((member) => {
    const searchable = (member.email ?? member.accountId).toLocaleLowerCase("fr-FR");
    return (!normalizedQuery || searchable.includes(normalizedQuery)) &&
      (!depuis || member.joinedOn >= depuis) &&
      (!jusqua || member.joinedOn <= jusqua);
  });
  const memberProfiles = await Promise.all(members.map(async (member) => {
    const profile = await getOrganizationMemberPrivateProfile(supabase, organizationId, member.accountId);
    const { data: signedPhoto } = profile.profilePhotoPath
      ? await supabase.storage.from("archer-profile-photos").createSignedUrl(profile.profilePhotoPath, 300)
      : { data: null };
    return {
      membershipId: member.membershipId,
      profile: { ...profile, profilePhotoUrl: signedPhoto?.signedUrl ?? null },
    };
  }));
  const profileByMembership = new Map(memberProfiles.map((item) => [item.membershipId, item.profile]));
  const history = await listOrganizationMembershipHistory(supabase, organizationId);
  const canEndMemberships = await canEndOrganizationMembership(supabase, organizationId);
  const currentMembership = members.find((member) => member.isCurrentAccount);
  const today = getParisDateInputValue();
  return <section className="v2-organizations-content">
    <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
    <p className="v2-eyebrow">GESTION DES ADHÉSIONS</p><h1>Membres de l’Organisation</h1>
    <p className="v2-auth-intro">Le Président, ou le Vice-président pendant une délégation présidentielle active, peut mettre fin à l’adhésion d’un autre membre. Le Secrétaire et le Secrétaire adjoint lorsque sa délégation est activée disposent d’un accès en consultation à cette liste, sans pouvoir de révocation. La clôture administrative ne remplace pas la démission personnelle.</p>
    {retire === "1" ? <p className="v2-auth-success" role="status">L’adhésion a été clôturée et son historique conservé.</p> : null}
    <LocalOrganizationMemberRecords organizationId={organizationId} notice={local} query={q} fromDate={depuis} toDate={jusqua} />
    {erreur ? <p className="v2-auth-error" role="alert">{erreur === "demission" ? "La démission n’a pas pu être enregistrée. Vérifiez la date et vos responsabilités en cours." : "La clôture a été refusée. Vérifiez le motif, vos droits et le maintien de deux responsables distincts pour une Organisation vérifiée."}</p> : null}
    {currentMembership ? <article className="v2-org-card">
      <h2>Quitter cette Organisation</h2>
      <p>Vous pouvez déclarer votre démission sans autorisation du Président. Elle mettra fin à votre adhésion ainsi qu’aux responsabilités et délégations que vous détenez dans cette Organisation. Cette démarche ne supprime pas votre compte Archer ni vos accès à d’autres espaces.</p>
      <form action={resignFromOrganizationAction} className="v2-auth-form">
        <input type="hidden" name="organization_id" value={organizationId}/>
        <label htmlFor="resignation-date">Date d’effet de la démission</label>
        <input id="resignation-date" name="effective_on" type="date" min={currentMembership.joinedOn} max={today} defaultValue={today} required/>
        <label className="v2-auth-legal" htmlFor="confirm-resignation">
          <input id="confirm-resignation" name="confirm_resignation" type="checkbox" value="yes" required/>
          Je confirme ma décision de quitter cette Organisation. Je comprends que mon adhésion et les responsabilités que j’y exerce prendront fin à la date indiquée.
        </label>
        <button type="submit" className="v2-auth-secondary">Confirmer ma démission</button>
      </form>
    </article> : null}
    <form method="get" className="v2-members-filters" role="search">
      <label htmlFor="members-search">Rechercher dans les adhérents</label>
      <input id="members-search" name="q" type="search" defaultValue={q} placeholder="E-mail ou identifiant (comptes Archer) ; nom, prénom ou téléphone (fiches locales)"/>
      <label htmlFor="members-from">Adhésion depuis</label>
      <input id="members-from" name="depuis" type="date" defaultValue={depuis}/>
      <label htmlFor="members-to">Adhésion jusqu’au</label>
      <input id="members-to" name="jusqua" type="date" defaultValue={jusqua}/>
      <div className="v2-members-filter-actions">
        <button type="submit" className="v2-org-edit-link">Filtrer</button>
        <Link className="v2-auth-brand" href={`/v2/organisations/${organizationId}/membres`}>Réinitialiser</Link>
      </div>
    </form>
    <p className="v2-members-count" aria-live="polite">{filteredMembers.length} adhérent(s) avec compte Archer affiché(s) sur {members.length}. La recherche par e-mail ou identifiant s’applique aux comptes Archer ; la recherche par nom, prénom, e-mail ou téléphone s’applique aux fiches locales. Les dates filtrent également les périodes locales et leur historique.</p>
    {filteredMembers.length === 0 ? <div className="v2-org-empty"><h2>{members.length === 0 ? "Aucun membre actif" : "Aucun résultat"}</h2><p>{members.length === 0 ? "Les adhérents actifs apparaîtront ici." : "Aucun adhérent ne correspond à ces critères."}</p></div> : <div className="v2-org-list">
      {filteredMembers.map((member) => <article className="v2-org-card" key={member.membershipId}>
        <div className="v2-org-card-top"><div><p className="v2-eyebrow">MEMBRE ACTIF</p><h2>{member.email ?? member.accountId}</h2><p>Adhérent depuis le {new Date(member.joinedOn + "T00:00:00").toLocaleDateString("fr-FR")}</p>
          {(() => {
            const profile = profileByMembership.get(member.membershipId);
            if (!profile) return null;
            const birthDate = profile.dateOfBirth ? new Date(profile.dateOfBirth + "T00:00:00") : null;
            const todayDate = new Date();
            let age = birthDate ? todayDate.getFullYear() - birthDate.getFullYear() : null;
            if (birthDate && (todayDate.getMonth() < birthDate.getMonth() ||
              (todayDate.getMonth() === birthDate.getMonth() && todayDate.getDate() < birthDate.getDate()))) age = (age ?? 0) - 1;
            return <div className="v2-org-empty">
              <h3>Informations privées réservées à l’Organisation</h3>
              <p><strong>E-mail :</strong> {profile.email ?? "Non renseigné"}</p>
              <p><strong>Date de naissance :</strong> {birthDate ? birthDate.toLocaleDateString("fr-FR") + (age !== null ? " · " + age + " ans" : "") : "Non renseignée"}</p>
              <p><strong>Photo de profil :</strong> {profile.profilePhotoPath ? "Photo enregistrée" : "Non renseignée"}</p>
              {profile.profilePhotoUrl ? <img src={profile.profilePhotoUrl} alt="Photo de profil du membre" width={144} height={144} className="rounded-lg object-cover" /> : null}
              <h4>Licences fédérales</h4>
              {profile.federationLicenses.length === 0 ? <p>Aucune licence fédérale renseignée.</p> : <ul>
                {profile.federationLicenses.map((license, index) => <li key={index}>
                  {license.federationName} : {license.licenseNumber}
                  {license.season ? " · Saison " + license.season : ""}
                  {license.status !== "active" ? " · " + (license.status === "expired" ? "Expirée" : "Inactive") : ""}
                </li>)}
              </ul>}
            </div>;
          })()}
        </div>
          {member.isCurrentAccount ? <span className="v2-org-status">Votre adhésion</span> : null}</div>
        {member.isCurrentAccount ? <p className="v2-auth-legal">Votre propre départ s’effectue depuis la démarche de démission personnelle ci-dessus.</p> : canEndMemberships ? <form action={endOrganizationMembershipByPresidentAction} className="v2-auth-form">
          <input type="hidden" name="organization_id" value={organizationId}/><input type="hidden" name="membership_id" value={member.membershipId}/>
          <label htmlFor={`reason-${member.membershipId}`}>Motif de clôture</label><input id={`reason-${member.membershipId}`} name="reason" type="text" minLength={3} maxLength={500} required placeholder="Motif administratif"/>
          <label htmlFor={`source-${member.membershipId}`}>Référence de la décision ou du dossier (facultatif)</label><input id={`source-${member.membershipId}`} name="source_reference" type="text" maxLength={500}/>
          <button className="v2-auth-secondary" type="submit">Mettre fin à cette adhésion</button>
        </form> : <p className="v2-auth-legal">Consultation uniquement : la clôture d’une adhésion est réservée au Président ou au Vice-président délégué.</p>}
      </article>)}
    </div>}
    <section className="v2-org-card">
      <h2>Historique des adhésions</h2>
      <p>Les admissions, renouvellements, démissions et clôtures administratives sont conservés dans une chronologie propre à cette Organisation. La consultation est réservée aux responsables habilités ; les références de documents et les données d’entraînement ne sont pas affichées.</p>
      {history.length === 0 ? <p>Aucun événement d’adhésion enregistré.</p> : <div className="v2-org-list">
        {history.map((event) => <article className="v2-org-empty" key={event.eventId}>
          <div className="v2-org-card-top">
            <div>
              <p className="v2-eyebrow">{({
                membership_recorded: "ADMISSION",
                membership_renewed: "RENOUVELLEMENT",
                resignation_recorded: "DÉMISSION PERSONNELLE",
                membership_ended: "FIN D’ADHÉSION",
                membership_corrected: "RECTIFICATION",
              } as const)[event.eventType]}</p>
              <h3>{event.memberEmail ?? event.accountId}</h3>
              <p>Date d’effet : {new Date(`${event.effectiveOn}T00:00:00`).toLocaleDateString("fr-FR")}</p>
            </div>
            <span className="v2-org-status">{new Date(event.recordedAt).toLocaleString("fr-FR")}</span>
          </div>
          <p>Enregistré par : {event.actorEmail ?? "Compte indisponible"}</p>
          <p>Origine : {({
            collegial_decision: "Décision de l’instance compétente",
            member_declaration: "Déclaration du membre",
            administrative_record: "Enregistrement administratif",
            system: "Système",
          } as const)[event.sourceKind]}</p>
          {event.reason ? <p><strong>Motif :</strong> {event.reason}</p> : null}
        </article>)}
      </div>}
    </section>
    <p className="v2-auth-legal">Le Président ne peut pas utiliser la procédure administrative pour mettre fin à sa propre adhésion. Le Vice-président délégué ne peut jamais mettre fin à l’adhésion du Président. Une révocation qui ferait tomber une Organisation vérifiée sous deux responsables distincts est refusée ; la nomination d’un remplaçant doit alors être effectuée avant la clôture.</p>
    <Link className="v2-auth-brand" href="/v2/organisations">← Retour aux Organisations</Link>
  </section>;
}
export default function OrganizationMembersPage({ params, searchParams }: { params: Promise<{ organizationId: string }>; searchParams: Promise<{ erreur?: string; retire?: string; local?: string; q?: string; depuis?: string; jusqua?: string }> }) {
  return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des membres…</section>}><MembersContent params={params} searchParams={searchParams}/></Suspense></main>;
}
