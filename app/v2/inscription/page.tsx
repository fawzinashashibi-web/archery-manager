import Link from "next/link";
import { Suspense } from "react";
import { signUp } from "./actions";
import { SignupTurnstileField } from "./turnstile-field";

async function SignUpContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; confirmation?: string; next?: string }>;
}) {
  const { erreur, confirmation, next } = await searchParams;
  const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
  const turnstileSecretKey = process.env.TURNSTILE_SECRET_KEY?.trim();
  const signupChallengeConfigured = Boolean(turnstileSiteKey && turnstileSecretKey);
  const signupChallengeUnconfigured = !turnstileSiteKey && !turnstileSecretKey;
  const signupAvailable = signupChallengeConfigured ||
    (process.env.NODE_ENV !== "production" && signupChallengeUnconfigured);

  return (
    <section className="v2-auth-card" aria-labelledby="v2-signup-title">
      <Link className="v2-auth-brand" href="/v2">← Archery Manager</Link>
      <p className="v2-eyebrow">CRÉER VOTRE ACCÈS</p>
      <h1 id="v2-signup-title">Créer mon compte Archer</h1>
      <p className="v2-auth-intro">Toute personne peut créer librement son compte Archer. Vous pourrez gérer votre profil, votre matériel et vos entraînements personnels sans adhérer à une Organisation. Les accès aux autres espaces nécessitent des adhésions, nominations ou autorisations distinctes.</p>
      {confirmation === "envoyee" ? (
        <p className="v2-auth-success" role="status">Si cette adresse peut être inscrite, un e-mail de confirmation vient d’être envoyé. Consultez votre messagerie pour activer votre compte.</p>
      ) : null}
      {erreur === "formulaire" ? <p className="v2-auth-error" role="alert">Vérifiez l’adresse e-mail et assurez-vous que les deux mots de passe sont identiques.</p> : null}
      {erreur === "politique" ? <p className="v2-auth-error" role="alert">Vous devez confirmer avoir compris la règle de fermeture différée du compte.</p> : null}
      {erreur === "verification" ? <p className="v2-auth-error" role="alert">La vérification anti-robot a échoué ou a expiré. Recommencez la vérification avant de créer votre compte.</p> : null}
      {erreur === "inscription" ? <p className="v2-auth-error" role="alert">L’inscription n’a pas pu aboutir. Vérifiez les informations et réessayez plus tard.</p> : null}
      {!signupAvailable ? <p className="v2-auth-error" role="status">La création de compte est momentanément indisponible : la protection anti-robot n’est pas encore configurée. Réessayez ultérieurement.</p> : null}
      <form action={signUp} className="v2-auth-form">
        <input type="hidden" name="next" value={next ?? ""} />
        <label htmlFor="signup-email">Adresse e-mail</label>
        <input id="signup-email" name="email" type="email" autoComplete="email" required />
        <label htmlFor="signup-password">Mot de passe</label>
        <input id="signup-password" name="password" type="password" autoComplete="new-password" required />
        <label htmlFor="signup-confirmation">Confirmer le mot de passe</label>
        <input id="signup-confirmation" name="password_confirmation" type="password" autoComplete="new-password" required />
        {signupChallengeConfigured && turnstileSiteKey ? <SignupTurnstileField siteKey={turnstileSiteKey} /> : null}
        <label className="v2-auth-legal" htmlFor="signup-closure-policy"><input id="signup-closure-policy" name="closure_policy_acknowledged" type="checkbox" value="yes" required /> J’ai compris qu’en cas de responsabilité dans une Organisation, la fermeture de mon compte est précédée d’un délai de 30 jours calendaires, que les entités concernées sont averties et que je peux annuler ma demande pendant ce délai. Cette fermeture du compte ne vaut pas demande de suppression de mes données personnelles.</label>
        <button type="submit" disabled={!signupAvailable}>Créer mon compte Archer <span aria-hidden="true">→</span></button>
      </form>
      <p className="v2-auth-legal">La création de votre compte Archer est libre. Elle ne crée aucune adhésion et ne donne aucun accès aux espaces privés d’une Organisation ou d’une Fédération.</p>
      <p className="v2-auth-switch">Vous avez déjà un compte ? <Link href={next ? `/v2/connexion?next=${encodeURIComponent(next)}` : "/v2/connexion"}>Se connecter</Link></p>
    </section>
  );
}

export default function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; confirmation?: string; next?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement…</section>}>
        <SignUpContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
