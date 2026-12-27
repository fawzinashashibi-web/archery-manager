import Link from "next/link";
import { Suspense } from "react";
import { signIn } from "./actions";

const confirmations: Record<string, string> = {
  motdepasse: "Votre mot de passe a été modifié. Vous pouvez maintenant vous connecter.",
};

const messages: Record<string, string> = {
  identifiants: "Connexion impossible. Vérifiez votre adresse e-mail et votre mot de passe.",
  confirmation: "Le lien de confirmation est invalide ou a expiré. Vous pouvez demander un nouvel e-mail en créant à nouveau votre demande.",
  motdepasse: "Votre mot de passe a été modifié. Vous pouvez maintenant vous connecter.",
};

async function SignInContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; confirmation?: string; next?: string }>;
}) {
  const { erreur, confirmation, next } = await searchParams;

  return (
    <section className="v2-auth-card" aria-labelledby="v2-signin-title">
      <Link className="v2-auth-brand" href="/v2">← Archery Manager</Link>
      <p className="v2-eyebrow">ESPACE PERSONNEL</p>
      <h1 id="v2-signin-title">Connexion</h1>
      <p className="v2-auth-intro">Connectez-vous avec votre compte personnel Archery Manager. Vos espaces et responsabilités seront associés à ce compte unique.</p>
      {confirmation && confirmations[confirmation] ? <p className="v2-auth-success" role="status">{confirmations[confirmation]}</p> : null}
      {erreur && messages[erreur] ? <p className="v2-auth-error" role="alert">{messages[erreur]}</p> : null}
      <form action={signIn} className="v2-auth-form">
        <input type="hidden" name="next" value={next ?? ""} />
        <label htmlFor="signin-email">Adresse e-mail</label>
        <input id="signin-email" name="email" type="email" autoComplete="email" required />
        <label htmlFor="signin-password">Mot de passe</label>
        <input id="signin-password" name="password" type="password" autoComplete="current-password" required />
        <button type="submit">Se connecter <span aria-hidden="true">→</span></button>
      </form>
      <p className="v2-auth-switch"><Link href="/v2/mot-de-passe-oublie">Mot de passe oublié ?</Link></p>
      <p className="v2-auth-switch">Vous n’avez pas encore de compte ? <Link href={next ? `/v2/inscription?next=${encodeURIComponent(next)}` : "/v2/inscription"}>Créer un compte Archer</Link></p>
    </section>
  );
}

export default function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; confirmation?: string; next?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement…</section>}>
        <SignInContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
