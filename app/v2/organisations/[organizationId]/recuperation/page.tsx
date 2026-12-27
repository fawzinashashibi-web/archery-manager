import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { submitGovernanceRecoveryConfirmation } from "./actions";

type RecoveryCase = {
  case_id: string;
  opened_at: string;
  confirmations_count: number;
  my_confirmation_submitted: boolean;
};

async function RecoveryContent({
  params,
  searchParams,
}: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ submitted?: string; error?: string }>;
}) {
  await requireCurrentAccount();
  const { organizationId } = await params;
  const query = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_organization_governance_recovery_case", {
    p_organization_id: organizationId,
  });

  if (error) {
    return <section className="v2-auth-card"><h1>Dossier de rétablissement</h1><p className="v2-auth-error">Ce dossier n’est pas accessible avec votre compte actuel.</p></section>;
  }

  const cases = Array.isArray(data) ? data as RecoveryCase[] : [];

  return (
    <section className="v2-auth-card v2-recovery-card" aria-labelledby="v2-recovery-title">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">PROCÉDURE EXCEPTIONNELLE</p>
      <h1 id="v2-recovery-title">Rétablissement de la gouvernance</h1>
      <p className="v2-auth-intro">Cette procédure exige deux confirmations indépendantes de personnes habilitées par les statuts de l’Organisation. L’autorité centrale vérifie ensuite les justificatifs et enregistre la désignation du successeur.</p>

      {query.submitted === "1" ? <p className="v2-auth-success" role="status">Votre confirmation a été enregistrée. Elle sera examinée avec celle d’une seconde personne indépendante.</p> : null}
      {query.error ? <p className="v2-auth-error" role="alert">La confirmation n’a pas pu être enregistrée. Vérifiez les informations fournies ou contactez l’assistance.</p> : null}

      {cases.length === 0 ? (
        <p className="v2-closure-empty">Aucun dossier de rétablissement ouvert n’est actuellement accessible pour cette Organisation.</p>
      ) : (
        <div className="v2-central-recovery-list">
          {cases.map(recoveryCase => (
            <article key={recoveryCase.case_id} className="v2-closure-pending">
              <p className="v2-eyebrow">DOSSIER {recoveryCase.case_id}</p>
              <p>Ouverture du dossier : {new Date(recoveryCase.opened_at).toLocaleDateString("fr-FR", { dateStyle: "long" })}.</p>
              <p className="v2-eyebrow">CONFIRMATIONS INDÉPENDANTES</p>
              <h2>{recoveryCase.confirmations_count} sur 2 reçue(s)</h2>
              {recoveryCase.confirmations_count >= 2 ? (
                <p>Les deux confirmations sont reçues. Le dossier est en attente de vérification par l’autorité centrale.</p>
              ) : recoveryCase.my_confirmation_submitted ? (
                <p className="v2-auth-success">Votre confirmation est enregistrée. Une seconde personne distincte doit confirmer avant l’examen central.</p>
              ) : (
                <form action={submitGovernanceRecoveryConfirmation} className="v2-recovery-form">
                  <input type="hidden" name="organizationId" value={organizationId} />
                  <input type="hidden" name="caseId" value={recoveryCase.case_id} />
                  <label htmlFor={`statutoryCapacity-${recoveryCase.case_id}`}>Votre qualité au regard des statuts</label>
                  <input id={`statutoryCapacity-${recoveryCase.case_id}`} name="statutoryCapacity" required minLength={2} maxLength={120} placeholder="Ex. Secrétaire adjoint, membre du bureau…" />
                  <label htmlFor={`sourceReference-${recoveryCase.case_id}`}>Référence du justificatif</label>
                  <input id={`sourceReference-${recoveryCase.case_id}`} name="sourceReference" required minLength={3} maxLength={500} placeholder="Ex. Procès-verbal d’assemblée du…" />
                  <p className="v2-closure-empty">Votre déclaration doit être personnelle et indépendante. L’autorité centrale vérifiera la qualité statutaire déclarée et le justificatif référencé.</p>
                  <label className="v2-recovery-attestation">
                    <input type="checkbox" name="statutoryAttestation" required />
                    J’atteste être habilité par les statuts à confirmer la composition de l’Organisation et certifie l’exactitude de la référence du justificatif.
                  </label>
                  <button className="v2-closure-primary" type="submit">Enregistrer ma confirmation</button>
                </form>
              )}
            </article>
          ))}
        </div>
      )}

    </section>
  );
}

export default function OrganizationGovernanceRecoveryPage(props: {
  params: Promise<{ organizationId: string }>;
  searchParams: Promise<{ submitted?: string; error?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement du dossier de rétablissement…</section>}>
        <RecoveryContent {...props} />
      </Suspense>
    </main>
  );
}
