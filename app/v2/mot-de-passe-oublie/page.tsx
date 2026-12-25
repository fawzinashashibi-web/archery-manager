import Link from "next/link";
import { Suspense } from "react";
import { requestPasswordReset } from "./actions";

async function ForgotPasswordContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; confirmation?: string }>;
}) {
  const { erreur, confirmation } = await searchParams;

  return (
    <section className="v2-auth-card" aria-labelledby="v2-forgot-title">
      <Link className="v2-auth-brand" href="/v2/connexion">← Retour à la connexion</Link>
      <p className="v2-eyebrow">RÉCUPÉRATION DU COMPTE</p>
      <h1 id="v2-forgot-title">Mot de passe oublié</h1>
      <p className="v2-auth-intro">Indiquez l’adresse e-mail associée à votre compte. Si un compte correspondant existe, vous recevrez un lien sécurisé pour choisir un nouveau mot de passe.</p>
      {confirmation === "envoyee" ? (
        <p className="v2-auth-success" role="status">Si cette adresse est associée à un compte, un e-mail de réinitialisation vient d’être envoyé. Consultez votre messagerie.</p>
      ) : null}
      {erreur === "formulaire" ? <p className="v2-auth-error" role="alert">Saisissez une adresse e-mail valide.</p> : null}
      {erreur === "envoi" ? <p className="v2-auth-error" role="alert">La demande n’a pas pu être traitée. Réessayez ultérieurement.</p> : null}
      <form action={requestPasswordReset} className="v2-auth-form">
        <label htmlFor="reset-email">Adresse e-mail</label>
        <input id="reset-email" name="email" type="email" autoComplete="email" required />
        <button type="submit">Envoyer le lien <span aria-hidden="true">→</span></button>
      </form>
    </section>
  );
}

export default function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; confirmation?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement…</section>}>
        <ForgotPasswordContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
