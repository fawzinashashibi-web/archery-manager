import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { requestAccountReactivation, signOut } from "../actions";

type RecoveryHold = {
  case_id: string;
  organization_id: string;
  organization_name: string;
  case_status: string;
  opened_at: string;
  confirmations_count: number;
};

async function AccountStatusContent({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const account = await getCurrentAccount();
  if (!account) redirect("/v2/connexion");
  if (account.status === "active" || account.status === "closure_requested") {
    redirect("/v2/compte");
  }

  const closed = account.status === "closed";
  const supabase = await createClient();
  const readiness = !closed && account.status === "suspended"
    ? await supabase.rpc("can_reactivate_my_account")
    : { data: false };
  const holdsResult = !closed && account.status === "suspended"
    ? await supabase.rpc("get_my_governance_recovery_holds")
    : { data: [] };
  const holds = Array.isArray(holdsResult.data) ? holdsResult.data as RecoveryHold[] : [];
  const canReactivate = readiness.data === true;
  const params = await searchParams;

  return (
    <section className="v2-auth-card v2-account-hold-card" aria-labelledby="v2-hold-title">
      <Link className="v2-auth-brand" href="/v2">← Accueil Archery Manager</Link>
      <p className="v2-eyebrow">ÉTAT DU COMPTE PERSONNEL</p>
      <h1 id="v2-hold-title">{closed ? "Compte fermé" : "Compte en veille"}</h1>
      {closed ? (
        <p className="v2-auth-intro">La fermeture de votre compte a été finalisée. Vos données et historiques sont conservés conformément aux règles applicables. Les espaces métier ne sont plus accessibles.</p>
      ) : (
        <>
          <p className="v2-auth-error" role="status">L’accès aux espaces métier est temporairement suspendu, car la continuité de gouvernance d’au moins une Organisation concernée doit être rétablie.</p>
          <p className="v2-auth-intro">Votre compte, vos données et vos historiques ne sont pas supprimés. La gouvernance doit d’abord être rétablie dans toutes les Organisations concernées. Le responsable qui effectue ce rétablissement ne peut pas réactiver votre compte personnel à votre place.</p>
          {holds.length > 0 ? (
            <div className="v2-closure-pending">
              <p className="v2-eyebrow">ORGANISATIONS CONCERNÉES</p>
              <ul>
                {holds.map(hold => (
                  <li key={hold.case_id}>
                    <strong>{hold.organization_name}</strong>
                    <p>{hold.case_status === "resolved" ? "Gouvernance rétablie" : `Rétablissement en cours — ${hold.confirmations_count} confirmation(s) reçue(s) sur 2`}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {params.error === "reactivation" ? <p className="v2-auth-error" role="alert">La réactivation n’a pas pu être effectuée. Vérifiez que la gouvernance est rétablie et reconnectez-vous avec votre adresse e-mail confirmée.</p> : null}
          {canReactivate ? (
            <div className="v2-closure-pending">
              <p>La gouvernance est rétablie. Une nouvelle connexion à votre adresse e-mail confirmée permet maintenant de vérifier votre identité.</p>
              <form action={requestAccountReactivation}>
                <button className="v2-closure-primary" type="submit">Demander la réactivation de mon compte</button>
              </form>
            </div>
          ) : (
            <p className="v2-auth-intro">La demande de réactivation sera disponible dès que toutes les Organisations concernées auront retrouvé deux responsables applicatifs distincts. Une nouvelle connexion à votre adresse e-mail confirmée sera alors exigée.</p>
          )}
        </>
      )}
      <form action={signOut}><button className="v2-auth-secondary" type="submit">Se déconnecter</button></form>
    </section>
  );
}

export default function AccountHoldPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de l’état du compte…</section>}>
        <AccountStatusContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
