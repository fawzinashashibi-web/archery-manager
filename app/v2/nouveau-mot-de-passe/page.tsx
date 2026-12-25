import Link from "next/link";
import { Suspense } from "react";
import { updatePassword } from "./actions";

async function NewPasswordContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string }>;
}) {
  const { erreur } = await searchParams;

  return (
    <section className="v2-auth-card" aria-labelledby="v2-new-password-title">
      <Link className="v2-auth-brand" href="/v2/connexion">← Retour à la connexion</Link>
      <p className="v2-eyebrow">SÉCURISATION DU COMPTE</p>
      <h1 id="v2-new-password-title">Choisir un nouveau mot de passe</h1>
      <p className="v2-auth-intro">Après avoir ouvert le lien reçu par e-mail, choisissez votre nouveau mot de passe personnel.</p>
      {erreur === "formulaire" ? <p className="v2-auth-error" role="alert">Les deux mots de passe doivent être renseignés et identiques.</p> : null}
      {erreur === "session" ? <p className="v2-auth-error" role="alert">La session de réinitialisation est absente ou expirée. Demandez un nouveau lien.</p> : null}
      {erreur === "modification" ? <p className="v2-auth-error" role="alert">Le mot de passe n’a pas pu être modifié. Demandez un nouveau lien ou réessayez.</p> : null}
      <form action={updatePassword} className="v2-auth-form">
        <label htmlFor="new-password">Nouveau mot de passe</label>
        <input id="new-password" name="password" type="password" autoComplete="new-password" required />
        <label htmlFor="new-password-confirmation">Confirmer le nouveau mot de passe</label>
        <input id="new-password-confirmation" name="password_confirmation" type="password" autoComplete="new-password" required />
        <button type="submit">Enregistrer le mot de passe <span aria-hidden="true">→</span></button>
      </form>
    </section>
  );
}

export default function NewPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement…</section>}>
        <NewPasswordContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
