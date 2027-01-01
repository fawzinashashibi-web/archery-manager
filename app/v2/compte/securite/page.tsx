import Link from "next/link";
import { Suspense } from "react";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { changePassword } from "./actions";

async function SecurityContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; modifie?: string }>;
}) {
  await requireCurrentAccount();
  const { erreur, modifie } = await searchParams;

  return (
    <section className="v2-auth-card v2-account-card" aria-labelledby="v2-security-title">
      <Link className="v2-auth-brand" href="/v2/archer">← Retour à mon profil Archer</Link>
      <p className="v2-eyebrow">SÉCURITÉ DU COMPTE PERSONNEL</p>
      <h1 id="v2-security-title">Modifier mon mot de passe</h1>
      <p className="v2-auth-intro">
        Vous pouvez remplacer à tout moment le mot de passe provisoire transmis lors de la création de votre compte, ou modifier votre mot de passe actuel. Ce changement s’applique à tous les espaces associés à votre compte personnel.
      </p>
      {modifie === "1" ? <p className="v2-auth-success" role="status">Votre mot de passe a été modifié. Utilisez désormais ce nouveau mot de passe lors de vos prochaines connexions.</p> : null}
      {erreur === "formulaire" ? <p className="v2-auth-error" role="alert">Saisissez votre mot de passe actuel, puis un nouveau mot de passe d’au moins 8 caractères et sa confirmation identique.</p> : null}
      {erreur === "identique" ? <p className="v2-auth-error" role="alert">Le nouveau mot de passe doit être différent du mot de passe actuel.</p> : null}
      {erreur === "mot-de-passe-actuel" ? <p className="v2-auth-error" role="alert">Le mot de passe actuel est incorrect. Vérifiez-le et réessayez.</p> : null}
      {erreur === "session" ? <p className="v2-auth-error" role="alert">Votre session ne permet pas cette opération. Reconnectez-vous puis réessayez.</p> : null}
      {erreur === "modification" ? <p className="v2-auth-error" role="alert">Le changement n’a pas abouti. Vérifiez que le nouveau mot de passe respecte les règles de sécurité du compte, puis réessayez.</p> : null}
      <form action={changePassword} className="v2-auth-form">
        <label htmlFor="current-password">Mot de passe actuel</label>
        <input id="current-password" name="current_password" type="password" autoComplete="current-password" required />
        <label htmlFor="new-password">Nouveau mot de passe (8 caractères minimum)</label>
        <input id="new-password" name="new_password" type="password" autoComplete="new-password" minLength={8} required />
        <label htmlFor="new-password-confirmation">Confirmer le nouveau mot de passe</label>
        <input id="new-password-confirmation" name="new_password_confirmation" type="password" autoComplete="new-password" minLength={8} required />
        <button type="submit">Enregistrer mon nouveau mot de passe <span aria-hidden="true">→</span></button>
      </form>
      <p className="v2-auth-switch"><Link href="/v2/mot-de-passe-oublie">Mot de passe actuel oublié ? Demander un lien de réinitialisation sécurisé.</Link></p>
    </section>
  );
}

export default function AccountSecurityPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string; modifie?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement…</section>}>
        <SecurityContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
