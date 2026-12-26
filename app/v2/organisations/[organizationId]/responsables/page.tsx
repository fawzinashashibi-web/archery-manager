import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationResponsibilityManagement } from "@/lib/v2/organizations/responsibility-management-service";
import { assignOrganizationResponsibilityAction, endOrganizationResponsibilityAction } from "./actions";

const labels = {
  president: "Président — responsable principal",
  secretary: "Secrétaire",
  treasurer: "Trésorier",
  it_manager: "Responsable informatique",
  vice_president: "Vice-président",
} as const;

async function ResponsibilityContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; nomme?: string; retire?: string }>;
}) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const { erreur, nomme, retire } = await searchParams;
  const supabase = await createClient();
  const data = await getOrganizationResponsibilityManagement(supabase, organizationId);
  const assignableMembers = data.eligibleMembers;

  return (
    <section className="v2-organizations-content">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">GOUVERNANCE DE L’APPLICATION</p>
      <h1>Responsables — {data.displayName}</h1>
      <p className="v2-auth-intro">
        Le Président, ou le Vice-président pendant une délégation présidentielle active, gère les responsabilités applicatives. Le Secrétaire peut consulter les attributions, sans pouvoir les modifier ni les révoquer. Une Organisation vérifiée doit conserver un Vice-président applicatif actif ; son remplacement est possible, mais sa révocation sans remplaçant est bloquée. Cette liste ne remplace pas la composition statutaire du bureau, qui reste déclarée et confirmée séparément.
      </p>
      {nomme === "1" ? <p className="v2-auth-success" role="status">La responsabilité a été attribuée.</p> : null}
      {retire === "1" ? <p className="v2-auth-success" role="status">La responsabilité a été clôturée.</p> : null}
      {erreur ? <p className="v2-auth-error" role="alert">L’opération a été refusée. Vérifiez les droits, l’adhésion active, la présence obligatoire d’un Vice-président dans une Organisation vérifiée et le maintien d’au moins deux responsables distincts.</p> : null}

      <div className="v2-org-card">
        <h2>Responsabilités actives</h2>
        <div className="v2-org-list">
          {data.assignments.map((assignment) => (
            <article className="v2-org-card" key={assignment.assignmentId}>
              <div className="v2-org-card-top">
                <div>
                  <p className="v2-eyebrow">{labels[assignment.responsibilityCode]}</p>
                  <h3>{assignment.email ?? assignment.accountId}</h3>
                  <p>Depuis le {new Date(`${assignment.assignedOn}T00:00:00`).toLocaleDateString("fr-FR")}</p>
                </div>
                {assignment.responsibilityCode === "president" ? <span className="v2-org-status">Non révocable ici</span> : assignment.responsibilityCode === "vice_president" && data.verificationStatus === "verified" ? <span className="v2-org-status">Remplacement requis</span> : null}
              </div>
              {assignment.responsibilityCode !== "president" && !(assignment.responsibilityCode === "vice_president" && data.verificationStatus === "verified") && data.canManage ? (
                <form action={endOrganizationResponsibilityAction} className="v2-auth-form">
                  <input type="hidden" name="organization_id" value={organizationId} />
                  <input type="hidden" name="assignment_id" value={assignment.assignmentId} />
                  <label htmlFor={`reason-${assignment.assignmentId}`}>Motif de fin de responsabilité</label>
                  <input id={`reason-${assignment.assignmentId}`} name="reason" type="text" minLength={3} maxLength={500} required placeholder="Fin de mission, remplacement…" />
                  <button className="v2-auth-secondary" type="submit">Retirer cette responsabilité</button>
                </form>
              ) : assignment.responsibilityCode !== "president" ? (
                <p className="v2-auth-legal">Consultation uniquement : la modification ou la révocation d’une responsabilité est réservée au Président ou au Vice-président délégué.</p>
              ) : null}
            </article>
          ))}
        </div>
      </div>

      {data.canManage ? <div className="v2-org-card">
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
      </div> : <p className="v2-auth-legal">Consultation uniquement : les nominations sont réservées au Président ou au Vice-président délégué.</p>}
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
  searchParams: Promise<{ erreur?: string; nomme?: string; retire?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des responsables…</section>}>
        <ResponsibilityContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
