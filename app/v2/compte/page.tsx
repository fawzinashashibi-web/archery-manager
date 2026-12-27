import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { signOut } from "./actions";

const statusLabels = {
  active: "Actif",
  closure_requested: "Fermeture demandée",
  suspended: "Suspendu",
  closed: "Fermé",
} as const;

async function AccountDetails({ searchParams }: { searchParams: Promise<{ reactivated?: string }> }) {
  await connection();
  const account = await requireCurrentAccount();
  const params = await searchParams;
  const unavailable = account.status === "suspended" || account.status === "closed";

  return (
    <section className="v2-auth-card v2-account-card" aria-labelledby="v2-account-title">
      <Link className="v2-auth-brand" href="/v2">← Accueil Archery Manager</Link>
      <p className="v2-eyebrow">VOTRE ESPACE PERSONNEL</p>
      <h1 id="v2-account-title">Compte personnel</h1>
      {params.reactivated === "1" ? <p className="v2-auth-success" role="status">Votre compte personnel est réactivé. Les responsabilités précédemment clôturées ne sont pas réattribuées automatiquement.</p> : null}
      <dl className="v2-account-details">
        <div><dt>Adresse e-mail</dt><dd>{account.email ?? "Non renseignée"}</dd></div>
        <div><dt>État du compte</dt><dd>{statusLabels[account.status]}</dd></div>
        <div><dt>Identifiant personnel</dt><dd>{account.id}</dd></div>
      </dl>
      {unavailable ? (
        <p className="v2-auth-error" role="status">L’accès aux espaces métier est suspendu pour ce compte. Contactez l’assistance Archery Manager si vous pensez qu’il s’agit d’une erreur.</p>
      ) : (
        <p className="v2-auth-success">Votre authentification est active. Les espaces Archer, Organisation et Fédération seront ouverts selon les profils, nominations et permissions qui vous seront attribués.</p>
      )}
      <Link className="v2-account-org-link" href="/v2/archer">Mon espace Archer <span aria-hidden="true">→</span></Link>
      <Link className="v2-account-org-link" href="/v2/organisations">Gérer mes Organisations <span aria-hidden="true">→</span></Link>
      <Link className="v2-account-org-link" href="/v2/compte/securite">Sécurité · Modifier mon mot de passe <span aria-hidden="true">→</span></Link>
      <Link className="v2-account-org-link" href="/v2/compte/adhesions">Mes demandes d’adhésion <span aria-hidden="true">→</span></Link>
      <Link className="v2-account-org-link" href="/v2/notifications">Mes notifications <span aria-hidden="true">→</span></Link>
      <Link className="v2-account-org-link" href="/v2/compte/fermeture">Fermeture de compte <span aria-hidden="true">→</span></Link>
      <form action={signOut}><button className="v2-auth-secondary" type="submit">Se déconnecter</button></form>
    </section>
  );
}

export default function AccountPage({ searchParams }: { searchParams: Promise<{ reactivated?: string }> }) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement de votre compte…</section>}>
        <AccountDetails searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
