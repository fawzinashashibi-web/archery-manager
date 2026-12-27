import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { getOrganizationAdjunctManagement } from "@/lib/v2/organizations/adjunct-management-service";
import {
  appointOrganizationAdjunctAction,
  endOrganizationAdjunctAppointmentAction,
  setOrganizationAdjunctActivationAction,
} from "./actions";

const officeLabels = { secretary: "Secrétaire", treasurer: "Trésorier" } as const;

async function AdjunctContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; nomme?: string; activation?: string; fin?: string }>;
}) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const data = await getOrganizationAdjunctManagement(supabase, organizationId);

  return (
    <section className="v2-organizations-content">
      <Link className="v2-auth-brand" href={`/v2/organisations/${organizationId}`}>← Espace Organisation</Link>
      <p className="v2-eyebrow">GOUVERNANCE DE L’APPLICATION</p>
      <h1>Adjoints — {data.displayName}</h1>
      <p className="v2-auth-intro">
        Le Secrétaire et le Trésorier peuvent chacun nommer un seul adjoint parmi les membres actifs. Le titulaire définit sa mission. L’adjoint n’exerce les droits de remplacement que pendant une activation temporaire, explicite et motivée. La nomination seule ne lui donne aucun droit opérationnel.
      </p>
      {query.nomme === "1" ? <p className="v2-auth-success" role="status">La nomination de l’adjoint est enregistrée.</p> : null}
      {query.activation === "active" ? <p className="v2-auth-success" role="status">L’activation temporaire est ouverte.</p> : null}
      {query.activation === "terminee" ? <p className="v2-auth-success" role="status">L’activation temporaire est terminée.</p> : null}
      {query.fin === "1" ? <p className="v2-auth-success" role="status">La délégation de l’adjoint est clôturée.</p> : null}
      {query.erreur ? <p className="v2-auth-error" role="alert">L’opération n’a pas été acceptée. Vérifiez votre rôle, l’adhésion active du membre, l’unicité de l’adjoint et le motif obligatoire.</p> : null}

      {data.assignments.length === 0 ? (
        <div className="v2-org-card">
          <h2>Aucun titulaire actif</h2>
          <p>Les adjoints ne peuvent être nommés qu’en présence d’un Secrétaire ou d’un Trésorier applicatif actif.</p>
        </div>
      ) : data.assignments.map((assignment) => (
        <article className="v2-org-card" key={assignment.assignmentId}>
          <div className="v2-org-card-top">
            <div>
              <p className="v2-eyebrow">{officeLabels[assignment.officeCode]}</p>
              <h2>{assignment.titularEmail ?? "Titulaire"}</h2>
              <p>Responsabilité active depuis le {new Date(`${assignment.assignedOn}T00:00:00`).toLocaleDateString("fr-FR")}</p>
            </div>
            <span className="v2-org-status">{assignment.delegation ? "Adjoint nommé" : "Aucun adjoint"}</span>
          </div>

          {assignment.delegation ? (
            <div className="v2-org-card">
              <h3>{assignment.delegation.adjunctEmail ?? assignment.delegation.adjunctAccountId}</h3>
              <p><strong>Mission :</strong> {assignment.delegation.taskLabel}</p>
              {assignment.delegation.taskDescription ? <p>{assignment.delegation.taskDescription}</p> : null}
              <p>
                <strong>Activation :</strong>{" "}
                {assignment.delegation.activationId
                  ? `Active depuis le ${new Date(assignment.delegation.activationStartsAt ?? "").toLocaleString("fr-FR")}`
                  : "Non activé — aucun droit de remplacement en cours"}
              </p>
              {assignment.canManageActivation ? (
                <form action={setOrganizationAdjunctActivationAction} className="v2-auth-form">
                  <input type="hidden" name="organization_id" value={organizationId} />
                  <input type="hidden" name="delegation_id" value={assignment.delegation.delegationId} />
                  <input type="hidden" name="activate" value={assignment.delegation.activationId ? "false" : "true"} />
                  <label htmlFor={`activation-reason-${assignment.assignmentId}`}>
                    {assignment.delegation.activationId ? "Motif de fin d’activation" : "Motif de l’activation temporaire"}
                  </label>
                  <input id={`activation-reason-${assignment.assignmentId}`} name="reason" type="text" minLength={3} maxLength={500} required
                    placeholder={assignment.delegation.activationId ? "Retour du titulaire…" : "Absence temporaire du titulaire…"} />
                  <button className="v2-auth-secondary" type="submit">
                    {assignment.delegation.activationId ? "Terminer l’activation" : "Activer temporairement l’adjoint"}
                  </button>
                </form>
              ) : null}
              {assignment.delegation.canEnd ? (
                <form action={endOrganizationAdjunctAppointmentAction} className="v2-auth-form">
                  <input type="hidden" name="organization_id" value={organizationId} />
                  <input type="hidden" name="delegation_id" value={assignment.delegation.delegationId} />
                  <label htmlFor={`end-reason-${assignment.assignmentId}`}>Motif de fin de nomination</label>
                  <input id={`end-reason-${assignment.assignmentId}`} name="reason" type="text" minLength={3} maxLength={500} required placeholder="Remplacement, fin de mission…" />
                  <button className="v2-auth-secondary" type="submit">Clôturer la nomination</button>
                </form>
              ) : null}
            </div>
          ) : assignment.canAppoint ? (
            <form action={appointOrganizationAdjunctAction} className="v2-auth-form">
              <input type="hidden" name="organization_id" value={organizationId} />
              <input type="hidden" name="titular_assignment_id" value={assignment.assignmentId} />
              <label htmlFor={`adjunct-member-${assignment.assignmentId}`}>Membre à nommer comme adjoint</label>
              <select id={`adjunct-member-${assignment.assignmentId}`} name="adjunct_account_id" required defaultValue="">
                <option value="" disabled>Choisir un membre actif</option>
                {data.eligibleMembers.map((member) => (
                  <option key={member.accountId} value={member.accountId}>{member.email ?? member.accountId}</option>
                ))}
              </select>
              <label htmlFor={`adjunct-task-${assignment.assignmentId}`}>Mission confiée</label>
              <input id={`adjunct-task-${assignment.assignmentId}`} name="task_label" type="text" minLength={2} maxLength={120} required placeholder="Ex. suivi administratif des adhésions" />
              <label htmlFor={`adjunct-description-${assignment.assignmentId}`}>Précisions sur la mission (facultatif)</label>
              <textarea id={`adjunct-description-${assignment.assignmentId}`} name="task_description" maxLength={1000} rows={3} />
              <button type="submit">Nommer cet adjoint</button>
            </form>
          ) : (
            <p className="v2-auth-legal">Consultation uniquement. Le titulaire nomme personnellement son adjoint ; le Président ou le Vice-président délégué peut gérer son activation temporaire et mettre fin à la nomination.</p>
          )}
        </article>
      ))}

      {data.history.some((entry) => entry.status === "ended") ? (
        <div className="v2-org-card">
          <h2>Historique des nominations clôturées</h2>
          <div className="v2-org-list">
            {data.history.filter((entry) => entry.status === "ended").map((entry) => (
              <article className="v2-org-card" key={entry.delegationId}>
                <p className="v2-eyebrow">{officeLabels[entry.officeCode]} adjoint</p>
                <h3>{entry.adjunctEmail ?? "Compte membre"}</h3>
                <p>Mission : {entry.taskLabel}</p>
                <p>Nomination du {new Date(entry.assignedOn + "T00:00:00").toLocaleDateString("fr-FR")}
                  {entry.endedOn ? " — clôturée le " + new Date(entry.endedOn + "T00:00:00").toLocaleDateString("fr-FR") : ""}</p>
                {entry.endReason ? <p>Motif de clôture : {entry.endReason}</p> : null}
                {entry.activationEvents.length ? (
                  <ul>
                    {entry.activationEvents.map((event, index) => (
                      <li key={entry.delegationId + "-" + index}>
                        {event.eventType === "activated" ? "Activation" : "Désactivation"} — {new Date(event.effectiveAt).toLocaleString("fr-FR")} : {event.reason}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}
          </div>
        </div>
      ) : null}
      <p className="v2-auth-legal">
        Les nominations et activations sont conservées dans les registres de gouvernance. La fin d’une nomination ferme automatiquement toute activation encore ouverte. Un adjoint ne peut pas nommer de sous-adjoint ni prolonger lui-même son activation.
      </p>
      <Link className="v2-auth-brand" href={`/v2/organisations/${organizationId}`}>← Retour à l’espace Organisation</Link>
    </section>
  );
}

export default function OrganizationAdjunctsPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; nomme?: string; activation?: string; fin?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des adjoints…</section>}>
        <AdjunctContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
