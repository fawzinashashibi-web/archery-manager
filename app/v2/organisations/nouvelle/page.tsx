import Link from "next/link";
import { Suspense } from "react";
import { createOrganizationAction } from "../actions";

async function NewOrganizationContent({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string }>;
}) {
  const { erreur } = await searchParams;

  return (
    <section className="v2-auth-card" aria-labelledby="v2-new-organization-title">
      <Link className="v2-auth-brand" href="/v2/organisations">← Mes Organisations</Link>
      <p className="v2-eyebrow">NOUVELLE FICHE</p>
      <h1 id="v2-new-organization-title">Créer une Organisation</h1>
      <p className="v2-auth-intro">La fiche sera créée en brouillon. Votre compte deviendra son responsable principal provisoire et pourra préparer les informations nécessaires à la vérification.</p>
      {erreur === "creation" ? <p className="v2-auth-error" role="alert">La création n’a pas abouti. Vérifiez les informations et réessayez.</p> : null}
      <form action={createOrganizationAction} className="v2-auth-form">
        <label htmlFor="organization-display-name">Nom de l’Organisation</label>
        <input id="organization-display-name" name="display_name" type="text" minLength={2} maxLength={160} required />
        <label htmlFor="organization-legal-name">Dénomination légale (facultatif)</label>
        <input id="organization-legal-name" name="legal_name" type="text" minLength={2} maxLength={200} />
        <button type="submit">Créer la fiche en brouillon <span aria-hidden="true">→</span></button>
      </form>
      <p className="v2-auth-legal">La création d’une fiche ne signifie pas que l’Organisation est vérifiée. Les fonctions réservées aux Organisations vérifiées restent indisponibles jusqu’à validation.</p>
    </section>
  );
}

export default function NewOrganizationPage({
  searchParams,
}: {
  searchParams: Promise<{ erreur?: string }>;
}) {
  return (
    <main className="v2-shell v2-auth-shell">
      <Suspense fallback={<section className="v2-auth-card" aria-live="polite">Chargement…</section>}>
        <NewOrganizationContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
