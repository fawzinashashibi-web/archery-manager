import Link from "next/link";
import { Suspense } from "react";
import { signUp } from "./actions";

async function SignUpContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; confirmation?: string }>;
}) {
  const { erreur, confirmation } = await searchParams;

  return (
    <section className="v2-auth-card" aria-labelledby="v2-signup-title">
      <Link className="v2-auth-brand" href="/v2">← Archery Manager</Link>
      <p className="v2-eyebrow">CRÉER VOTRE ACCÈS</p>
      <h1 id="v2-signup-title">Un compte personnel</h1>
      <p className="v2-auth-intro">Un seul compte vous permettra ensuite d’accéder à votre espace Archer et, selon vos nominations et autorisations, aux espaces de vos organisations et fédérations.</p>
      {confirmation === "envoyee" ? (
        <p className="v2-auth-success" role="status">Si cette adresse peut être inscrite, un e-mail de confirmation vient d’être envoyé. Consultez votre messagerie pour activer votre compte.</p>
      ) : null}
      {erreur === "formulaire" ? <p className="v2-auth-error" role="alert">Vérifiez l’adresse e-mail et assurez-vous que les deux mots de passe sont identiques.</p> : null}
      {erreur === "inscription" ? <p className="v2-auth-error" role="alert">L’inscription n’a pas pu aboutir. Vérifiez les informations et réessayez plus tard.</p> : null}
      <form action={signUp} className="v2-auth-form">
        <label htmlFor="signup-email">Adresse e-mail</label>
        <input id="signup-email" name="email" type="email" autoComplete="email" required />
        <label htmlFor="signup-password">Mot de passe</label>
        <input id="signup-password" name="password" type="password" autoComplete="new-password" required />
        <label htmlFor="signup-confirmation">Confirmer le mot de passe</label>
        <input id="signup-confirmation" name="password_confirmation" type="password" autoComplete="new-password" required />
        <button type="submit">Créer mon compte <span aria-hidden="true">→</span></button>
      </form>
      <p className="v2-auth-legal">La création du compte ne crée aucune adhésion et n’attribue aucun rôle dans une organisation ou une fédération.</p>
      <p className="v2-auth-switch">Vous avez déjà un compte ? <Link href="/v2/connexion">Se connecter</Link></p>
    </section>
  );
}

export default function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; confirmation?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement…</section>}>
        <SignUpContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
