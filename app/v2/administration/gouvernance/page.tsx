import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { resolveGovernanceRecoveryCase } from "./actions";

type Confirmation = {
  account_id: string;
  statutory_capacity: string;
  source_reference: string;
  submitted_at: string;
};

type RecoveryCase = {
  case_id: string;
  organization_id: string;
  organization_name: string;
  affected_account_id: string;
  closure_request_id: string;
  opened_at: string;
  confirmations: Confirmation[];
};

async function CentralRecoveryContent({ searchParams }: {
  searchParams: Promise<{ resolved?: string; error?: string }>;
}) {
  await requireCurrentAccount();
  const params = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_platform_governance_recovery_cases");
  const cases = !error && Array.isArray(data) ? data as RecoveryCase[] : [];

  return (
    <section className="v2-auth-card v2-recovery-card v2-central-recovery-card" aria-labelledby="v2-central-recovery-title">
      <Link className="v2-auth-brand" href="/v2">← Accueil Archery Manager</Link>
      <p className="v2-eyebrow">AUTORITÉ CENTRALE</p>
      <h1 id="v2-central-recovery-title">Vérification des dossiers de gouvernance</h1>
      <p className="v2-auth-intro">L’autorité centrale examine les deux confirmations indépendantes, vérifie les justificatifs, puis enregistre le successeur conformément à la composition statutaire confirmée. Elle ne réactive jamais le compte personnel suspendu.</p>

      {params.resolved === "1" ? <p className="v2-auth-success" role="status">Le rétablissement de la gouvernance a été enregistré.</p> : null}
      {params.error ? <p className="v2-auth-error" role="alert">Le dossier n’a pas pu être résolu. Vérifiez les confirmations, les justificatifs et les responsables proposés.</p> : null}

      {error ? (
        <p className="v2-auth-error" role="alert">Cet espace est réservé aux comptes expressément habilités comme administrateurs centraux.</p>
      ) : cases.length === 0 ? (
        <p className="v2-closure-empty">Aucun dossier ne nécessite actuellement de vérification centrale.</p>
      ) : (
        <div className="v2-central-recovery-list">
          {cases.map(item => (
            <article key={item.case_id} className="v2-closure-pending">
              <p className="v2-eyebrow">DOSSIER {item.case_id}</p>
              <h2>{item.organization_name}</h2>
              <p>Compte concerné : <code>{item.affected_account_id}</code></p>
              <p>Ouverture : {new Date(item.opened_at).toLocaleDateString("fr-FR", { dateStyle: "long" })}</p>
              <h3>Confirmations et justificatifs</h3>
              <ul className="v2-central-confirmations">
                {item.confirmations.map((confirmation, index) => (
                  <li key={confirmation.account_id}>
                    <strong>Confirmation {index + 1} — {confirmation.statutory_capacity}</strong>
                    <p>Compte : <code>{confirmation.account_id}</code></p>
                    <p>Justificatif : {confirmation.source_reference}</p>
                    <time dateTime={confirmation.submitted_at}>{new Date(confirmation.submitted_at).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</time>
                  </li>
                ))}
              </ul>
              {item.confirmations.length < 2 ? <p className="v2-auth-error">Deux confirmations indépendantes sont nécessaires avant la résolution.</p> : (
                <form action={resolveGovernanceRecoveryCase} className="v2-recovery-form">
                  <input type="hidden" name="caseId" value={item.case_id} />
                  <label htmlFor={`successor-${item.case_id}`}>Compte du successeur</label>
                  <input id={`successor-${item.case_id}`} name="successorAccountId" required placeholder="UUID du compte personnel" />
                  <label htmlFor={`successor-role-${item.case_id}`}>Responsabilité applicative attribuée</label>
                  <select id={`successor-role-${item.case_id}`} name="successorResponsibilityCode" required defaultValue="president">
                    <option value="president">Président</option>
                    <option value="secretary">Secrétaire</option>
                    <option value="treasurer">Trésorier</option>
                    <option value="it_manager">Responsable informatique</option>
                  </select>
                  <label htmlFor={`successor-capacity-${item.case_id}`}>Qualité statutaire vérifiée du successeur</label>
                  <input id={`successor-capacity-${item.case_id}`} name="successorStatutoryCapacity" required minLength={2} maxLength={120} placeholder="Qualité prévue par les statuts et la composition confirmée" />
                  <label htmlFor={`resolution-ref-${item.case_id}`}>Référence du contrôle central</label>
                  <input id={`resolution-ref-${item.case_id}`} name="resolutionReference" required minLength={3} maxLength={500} placeholder="Référence du dossier et des pièces vérifiées" />
                  <p className="v2-closure-empty">Si la nomination du successeur ne rétablit pas à elle seule deux responsables applicatifs distincts, renseignez également un second responsable.</p>
                  <label htmlFor={`second-manager-${item.case_id}`}>Compte du second responsable (facultatif)</label>
                  <input id={`second-manager-${item.case_id}`} name="secondManagerAccountId" placeholder="UUID du compte personnel" />
                  <label htmlFor={`second-role-${item.case_id}`}>Responsabilité du second responsable</label>
                  <select id={`second-role-${item.case_id}`} name="secondManagerResponsibilityCode" defaultValue="">
                    <option value="">Aucune</option>
                    <option value="secretary">Secrétaire</option>
                    <option value="treasurer">Trésorier</option>
                    <option value="it_manager">Responsable informatique</option>
                  </select>
                  <label className="v2-recovery-attestation">
                    <input type="checkbox" name="documentsVerified" required />
                    J’atteste avoir vérifié les deux confirmations indépendantes et les justificatifs, et avoir contrôlé la conformité de la désignation aux statuts et à la composition confirmée.
                  </label>
                  <button className="v2-closure-primary" type="submit">Valider le rétablissement de la gouvernance</button>
                </form>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default function CentralGovernanceRecoveryPage({ searchParams }: {
  searchParams: Promise<{ resolved?: string; error?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement des dossiers centraux…</section>}>
        <CentralRecoveryContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
