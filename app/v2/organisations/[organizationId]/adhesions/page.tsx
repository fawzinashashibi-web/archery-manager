import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { listPendingOrganizationApplications } from "@/lib/v2/organizations/membership-application-admin-service";
import { listOrganizationMembershipApplicationHistory } from "@/lib/v2/organizations/membership-application-history-service";
import { recordOrganizationApplicationDecisionAction } from "./actions";
import { getParisDateInputValue } from "@/lib/v2/organizations/date-utils";

async function ApplicationQueueContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; enregistre?: string }>;
}) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const { erreur, enregistre } = await searchParams;
  const supabase = await createClient();
  const applications = await listPendingOrganizationApplications(supabase, organizationId);
  const history = (await listOrganizationMembershipApplicationHistory(supabase, organizationId)).filter((item) => item.status !== "submitted");
  const today = getParisDateInputValue();

  return (
    <section className="v2-organizations-content">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">GESTION DES ADHÉSIONS</p>
      <h1>Demandes en attente</h1>
      <p className="v2-auth-intro">
        Cette file est accessible au Président, au Vice-président lorsqu’il exerce sa délégation, au Secrétaire ou au Secrétaire adjoint lorsque sa délégation est activée. Elle permet uniquement d’enregistrer le résultat d’une décision déjà prise par l’instance compétente : ni le Secrétaire ni son adjoint ne prennent eux-mêmes la décision d’admission.
      </p>
      {enregistre === "1" ? <p className="v2-auth-success" role="status">La décision a été enregistrée. En cas d’approbation, l’adhésion a également été créée.</p> : null}
      {erreur === "decision" ? <p className="v2-auth-error" role="alert">La décision n’a pas pu être enregistrée. Vérifiez les données et les droits du compte ; aucune décision partielle n’a été conservée.</p> : null}
      {applications.length === 0 ? (
        <div className="v2-org-empty">
          <h2>Aucune demande en attente</h2>
          <p>Les candidatures déposées auprès de cette Organisation apparaîtront ici. Une délégation active du Secrétaire adjoint permet d’assurer la continuité lorsque le titulaire est indisponible.</p>
        </div>
      ) : (
        <div className="v2-org-list">
          {applications.map((application) => (
            <article className="v2-org-card" key={application.applicationId}>
              <div className="v2-org-card-top">
                <div>
                  <p className="v2-eyebrow">CANDIDATURE REÇUE</p>
                  <h2>{application.applicantEmail ?? "Coordonnées non partagées"}</h2>
                  <p>Déposée le {new Date(application.submittedAt).toLocaleDateString("fr-FR")}</p>
                </div>
                <span className="v2-org-status">En attente</span>
              </div>
              {application.selectedOfferLabel ? (
                <div className="v2-auth-legal">
                  <strong>Formule choisie : {application.selectedOfferLabel}</strong>
                  {application.selectedOfferAmountCents !== null ? (
                    <p>{(application.selectedOfferAmountCents / 100).toLocaleString("fr-FR", { style: "currency", currency: application.selectedOfferCurrency ?? "EUR" })}{application.selectedOfferPeriodLabel ? ` · ${application.selectedOfferPeriodLabel}` : ""}</p>
                  ) : null}
                </div>
              ) : (
                <p className="v2-auth-legal">Aucune formule tarifée n’a été sélectionnée pour cette demande.</p>
              )}
              <p className="v2-auth-legal">
                N’enregistrez que la décision effectivement prise par le conseil ou l’instance compétente. La référence du procès-verbal ou de la décision est facultative, mais recommandée pour la traçabilité.
              </p>
              <form action={recordOrganizationApplicationDecisionAction} className="v2-auth-form">
                <input type="hidden" name="organization_id" value={organizationId} />
                <input type="hidden" name="application_id" value={application.applicationId} />
                <input type="hidden" name="outcome" value="approved" />
                <h3>Enregistrer une décision favorable</h3>
                <label htmlFor={`approved-date-${application.applicationId}`}>Date de la décision</label>
                <input id={`approved-date-${application.applicationId}`} name="decided_on" type="date" max={today} defaultValue={today} required />
                <label htmlFor={`approved-body-${application.applicationId}`}>Instance ayant pris la décision</label>
                <input id={`approved-body-${application.applicationId}`} name="competent_body" type="text" minLength={2} maxLength={160} placeholder="Conseil d’administration" required />
                <label htmlFor={`approved-ref-${application.applicationId}`}>Référence du procès-verbal (facultatif)</label>
                <input id={`approved-ref-${application.applicationId}`} name="source_reference" type="text" maxLength={500} />
                <label htmlFor={`approved-effective-${application.applicationId}`}>Date d’effet de l’adhésion</label>
                <input id={`approved-effective-${application.applicationId}`} name="membership_effective_on" type="date" max={today} defaultValue={today} required />
                <button type="submit">Enregistrer la décision et l’adhésion</button>
              </form>
              <form action={recordOrganizationApplicationDecisionAction} className="v2-auth-form">
                <input type="hidden" name="organization_id" value={organizationId} />
                <input type="hidden" name="application_id" value={application.applicationId} />
                <input type="hidden" name="outcome" value="refused" />
                <h3>Enregistrer une décision défavorable</h3>
                <label htmlFor={`refused-date-${application.applicationId}`}>Date de la décision</label>
                <input id={`refused-date-${application.applicationId}`} name="decided_on" type="date" max={today} defaultValue={today} required />
                <label htmlFor={`refused-body-${application.applicationId}`}>Instance ayant pris la décision</label>
                <input id={`refused-body-${application.applicationId}`} name="competent_body" type="text" minLength={2} maxLength={160} placeholder="Conseil d’administration" required />
                <label htmlFor={`refused-ref-${application.applicationId}`}>Référence du procès-verbal (facultatif)</label>
                <input id={`refused-ref-${application.applicationId}`} name="source_reference" type="text" maxLength={500} />
                <button className="v2-auth-secondary" type="submit">Enregistrer le refus</button>
              </form>
            </article>
          ))}
        </div>
      )}

    <section className="v2-org-card">
      <h2>Historique des candidatures</h2>
      <p>Les admissions, refus et retraits restent consultables par les responsables habilités. Les références des procès-verbaux ne sont pas exposées ici.</p>
      {history.length === 0 ? <p>Aucune candidature clôturée pour le moment.</p> : <div className="v2-org-list">
        {history.map((item) => <article className="v2-org-empty" key={item.applicationId}>
          <div className="v2-org-card-top">
            <div><p className="v2-eyebrow">CANDIDATURE CLÔTURÉE</p><h3>{item.applicantEmail ?? "Coordonnées non partagées"}</h3>
              <p>Déposée le {new Date(item.submittedAt).toLocaleDateString("fr-FR")}</p></div>
            <span className="v2-org-status">{item.status === "admitted" || item.status === "approved" ? "Adhésion accordée" : item.status === "refused" ? "Refusée" : "Retirée par le candidat"}</span>
          </div>
          {item.selectedOfferLabel ? <p>Formule : {item.selectedOfferLabel}{item.selectedOfferAmountCents !== null ? ` · ${(item.selectedOfferAmountCents / 100).toLocaleString("fr-FR", { style: "currency", currency: item.selectedOfferCurrency ?? "EUR" })}` : ""}{item.selectedOfferPeriodLabel ? ` · ${item.selectedOfferPeriodLabel}` : ""}</p> : null}
          {item.decisionOutcome ? <p>Décision du {item.decidedOn ? new Date(`${item.decidedOn}T00:00:00`).toLocaleDateString("fr-FR") : "—"} par {item.competentBody ?? "l’instance compétente"} ; enregistrée par un responsable habilité.</p> : item.withdrawnAt ? <p>Retirée le {new Date(item.withdrawnAt).toLocaleDateString("fr-FR")}.</p> : null}
        </article>)}
      </div>}
    </section>
    </section>
  );
}

export default function OrganizationMembershipApplicationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ erreur?: string; enregistre?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des demandes…</section>}>
        <ApplicationQueueContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
