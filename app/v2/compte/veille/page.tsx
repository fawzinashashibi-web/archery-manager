import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getCurrentAccount } from "@/lib/supabase/auth";
import { signOut } from "../actions";

async function AccountStatusContent() {
  const account = await getCurrentAccount();
  if (!account) redirect("/v2/connexion");
  if (account.status === "active" || account.status === "closure_requested") {
    redirect("/v2/compte");
  }

  const closed = account.status === "closed";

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
          <p className="v2-auth-intro">Votre compte, vos données et vos historiques ne sont pas supprimés. Une fois la gouvernance rétablie, vous pourrez demander une réactivation après vérification de votre identité. Un autre responsable peut rétablir la gouvernance, mais ne peut pas réactiver votre compte personnel à votre place.</p>
        </>
      )}
      <form action={signOut}><button className="v2-auth-secondary" type="submit">Se déconnecter</button></form>
    </section>
  );
}

export default function AccountHoldPage() {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de l’état du compte…</section>}>
        <AccountStatusContent />
      </Suspense>
    </main>
  );
}
