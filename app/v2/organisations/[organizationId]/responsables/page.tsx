import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationResponsibilityManagement } from "@/lib/v2/organizations/responsibility-management-service";
import { getItAccessAdministrationStatus } from "@/lib/v2/organizations/it-access-administration-service";
import { assignOrganizationResponsibilityAction, endOrganizationResponsibilityAction, setItAccessAdministrationAuthorizationAction } from "./actions";

const labels = {
  president: "Président — responsable principal",
  secretary: "Secrétaire",
  treasurer: "Trésorier",
  it_manager: "Responsable informatique",
  vice_president: "Vice-président",
} as const;
const dateLabel = (value: string) => new Date(`${value}T00:00:00`).toLocaleDateString("fr-FR");

async function ResponsibilityContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; nomme?: string; retire?: string; "autorisation-informatique"?: string }>;
}) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const query = await searchParams;
  const { erreur, nomme, retire } = query;
  const supabase = await createClient();
  const data = await getOrganizationResponsibilityManagement(supabase, organizationId);
  const assignableMembers = data.eligibleMembers;
  const activeAssignments = data.assignments.filter((assignment) => assignment.status === "active");
  const endedAssignments = data.assignments.filter((assignment) => assignment.status === "ended");
  const itManager = activeAssignments.find((assignment) => assignment.responsibilityCode === "it_manager");
  const itAccessStatus = data.canManage ? await getItAccessAdministrationStatus(supabase, organizationId) : null;

  return (
    <section className="v2-organizations-content">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">GOUVERNANCE DE L’APPLICATION</p>
      <h1>Responsables — {data.displayName}</h1>
      <p className="v2-auth-intro">
        Le Président, ou le Vice-président pendant une délégation présidentielle active, peut gérer les opérations de gouvernance autorisées. La nomination et la révocation des responsables restent réservées au Président. Le Secrétaire peut consulter les attributions, sans pouvoir les modifier ni les révoquer. Une Organisation vérifiée doit conserver un Vice-président applicatif actif ; son remplacement est possible, mais sa révocation sans remplaçant est bloquée. Cette liste ne remplace pas la composition statutaire du bureau, qui reste déclarée et confirmée séparément.
      </p>
      {nomme === "1" ? <p className="v2-auth-success" role="status">La responsabilité a été attribuée.</p> : null}
      {retire === "1" ? <p className="v2-auth-success" role="status">La responsabilité a été clôturée.</p> : null}
      {erreur ? <p className="v2-auth-error" role="alert">L’opération a été refusée. Vérifiez les droits, l’adhésion active, la présence obligatoire d’un Vice-président dans une Organisation vérifiée et le maintien d’au moins deux responsables distincts.</p> : null}
      {query["autorisation-informatique"] === "accordee" ? <p className="v2-auth-success" role="status">L’autorisation du Responsable informatique a été enregistrée. Il peut maintenant gérer les accès de cette Organisation depuis la page dédiée.</p> : null}
      {query["autorisation-informatique"] === "retiree" ? <p className="v2-auth-success" role="status">L’autorisation du Responsable informatique a été retirée.</p> : null}
      {erreur === "autorisation-informatique" ? <p className="v2-auth-error" role="alert">L’autorisation informatique n’a pas pu être modifiée. Vérifiez que vous êtes Président ou Vice-président actuellement délégué et qu’un Responsable informatique actif est nommé.</p> : null}

      <div className="v2-org-card">
        <h2>Responsabilités actives</h2>
        <div className="v2-org-list">
          {activeAssignments.map((assignment) => (
            <article className="v2-org-card" key={assignment.assignmentId}>
              <div className="v2-org-card-top">
                <div>
                  <p className="v2-eyebrow">{labels[assignment.responsibilityCode]}</p>
                  <h3>{assignment.email ?? assignment.accountId}</h3>
                  <p>Depuis le {dateLabel(assignment.assignedOn)}</p>
                </div>
                {assignment.responsibilityCode === "president" ? <span className="v2-org-status">Non révocable ici</span> : assignment.responsibilityCode === "vice_president" && data.verificationStatus === "verified" ? <span className="v2-org-status">Remplacement requis</span> : null}
              </div>
              {assignment.responsibilityCode !== "president" && !(assignment.responsibilityCode === "vice_president" && data.verificationStatus === "verified") && data.canRevoke ? (
                <form action={endOrganizationResponsibilityAction} className="v2-auth-form">
                  <input type="hidden" name="organization_id" value={organizationId} />
                  <input type="hidden" name="assignment_id" value={assignment.assignmentId} />
                  <label htmlFor={`reason-${assignment.assignmentId}`}>Motif de fin de responsabilité</label>
                  <input id={`reason-${assignment.assignmentId}`} name="reason" type="text" minLength={3} maxLength={500} required placeholder="Fin de mission, remplacement…" />
                  <button className="v2-auth-secondary" type="submit">Retirer cette responsabilité</button>
                </form>
              ) : assignment.responsibilityCode !== "president" ? (
                <p className="v2-auth-legal">Consultation uniquement : seul le Président peut révoquer une responsabilité. Le Vice-président délégué peut gérer les autres opérations de gouvernance, sans pouvoir de révocation.</p>
              ) : null}
            </article>
          ))}
        </div>
      </div>

      {endedAssignments.length > 0 ? <div className="v2-org-card">
        <h2>Historique des responsabilités</h2>
        <p className="v2-auth-legal">Les anciennes attributions restent consultables et ne peuvent pas être modifiées.</p>
        <div className="v2-org-list">
          {endedAssignments.map((assignment) => (
            <article className="v2-org-card" key={assignment.assignmentId}>
              <div className="v2-org-card-top">
                <div>
                  <p className="v2-eyebrow">{labels[assignment.responsibilityCode]}</p>
                  <h3>{assignment.email ?? assignment.accountId}</h3>
                  <p>Du {dateLabel(assignment.assignedOn)} au {assignment.endedOn ? dateLabel(assignment.endedOn) : "—"}</p>
                </div>
                <span className="v2-org-status">Clôturée</span>
              </div>
              {assignment.endReason ? <p className="v2-auth-legal">Motif : {assignment.endReason}</p> : null}
            </article>
          ))}
        </div>
      </div> : null}

      {data.canManage ? <div className="v2-org-card">
        <h2>Administration des accès par le Responsable informatique</h2>
        <p>Cette autorisation permet uniquement au Responsable informatique actuellement nommé d’administrer les accès à cette Organisation. Elle ne permet ni de supprimer un compte personnel Archery Manager, ni d’intervenir dans une autre entité.</p>
        {!itManager ? (
          <p className="v2-auth-legal">Nommez d’abord un Responsable informatique actif pour pouvoir lui accorder cette autorisation.</p>
        ) : (
          <>
            <p className="v2-auth-legal">Responsable informatique : {itManager.email ?? itManager.accountId}</p>
            <p className="v2-auth-legal">État : {itAccessStatus?.authorized ? "Autorisation active" : "Aucune autorisation active"}.</p>
            {itAccessStatus?.authorized ? <Link className="v2-auth-brand" href={`/v2/organisations/${organizationId}/acces`}>Ouvrir l’administration des accès →</Link> : null}
            <form action={setItAccessAdministrationAuthorizationAction} className="v2-auth-form">
              <input type="hidden" name="organization_id" value={organizationId} />
              <input type="hidden" name="authorized" value={itAccessStatus?.authorized ? "false" : "true"} />
              <label htmlFor="it-access-reason">Motif de la décision</label>
              <input id="it-access-reason" name="reason" type="text" minLength={3} maxLength={500} required placeholder={itAccessStatus?.authorized ? "Motif du retrait" : "Motif de l’autorisation"} />
              <button className="v2-auth-secondary" type="submit">{itAccessStatus?.authorized ? "Retirer l’autorisation" : "Autoriser l’administration des accès"}</button>
            </form>
          </>
        )}
      </div> : null}

      {data.canRevoke ? <div className="v2-org-card">
        <h2>Nommer un responsable</h2>
        {assignableMembers.length === 0 ? (
          <p>Aucun autre membre actif n’est disponible. Une personne doit d’abord être membre de l’Organisation avec un compte personnel actif.</p>
        ) : (
          <form action={assignOrganizationResponsibilityAction} className="v2-auth-form">
            <input type="hidden" name="organization_id" value={organizationId} />
            <label htmlFor="responsibility-code">Responsabilité à attribuer</label>
            <select id="responsibility-code" name="responsibility_code" required defaultValue="secretary">
              <option value="secretary">Secrétaire</option>
              <option value="treasurer">Trésorier</option>
              <option value="it_manager">Responsable informatique</option>
              <option value="vice_president">Vice-président</option>
            </select>
            <label htmlFor="responsibility-account">Membre à nommer</label>
            <select id="responsibility-account" name="account_id" required defaultValue="">
              <option value="" disabled>Choisir un membre actif</option>
              {assignableMembers.map((member) => (
                <option key={member.accountId} value={member.accountId}>{member.email ?? member.accountId}</option>
              ))}
            </select>
            <button type="submit">Enregistrer la nomination</button>
          </form>
        )}
      </div> : <p className="v2-auth-legal">La nomination des responsables est réservée au Président. Le Vice-président délégué peut gérer les autres opérations de gouvernance autorisées, mais ne peut pas nommer ni révoquer les responsables.</p>}
      <p className="v2-auth-legal">
        Le Vice-président ne peut intervenir que pendant une délégation présidentielle active. Il ne peut ni modifier sa propre désignation ni s’attribuer une autre responsabilité. Dans une Organisation vérifiée, le Vice-président ne peut être retiré qu’au moyen d’un remplacement ; une révocation qui ferait tomber l’entité sous deux responsables distincts est également refusée.
      </p>
      <Link className="v2-auth-brand" href="/v2/organisations">← Retour aux Organisations</Link>
    </section>
  );
}

export default function OrganizationResponsibilitiesPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; nomme?: string; retire?: string; "autorisation-informatique"?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des responsables…</section>}>
        <ResponsibilityContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
