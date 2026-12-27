import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { saveArcherTrainingSessionAction } from "../../../training-actions";

async function Content({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  await connection();
  await requireCurrentAccount();
  const query = await searchParams;
  return (
    <section className="v2-auth-card v2-account-card">
      <Link className="v2-auth-brand" href="/v2/archer/activites/entrainements">← Retour aux entraînements</Link>
      <p className="v2-eyebrow">ESPACE ARCHER · NOUVELLE SÉANCE</p>
      <h1>Créer un Entraînement</h1>
      <p className="v2-auth-intro">Créez une séance à la fois. Après son enregistrement, vous pourrez définir un parcours (individuel : plusieurs parcours possibles) et leur composition de cibles. Pour préparer plusieurs séances, recommencez cette opération.</p>
      {query.erreur === "entrainement" ? <p className="v2-auth-error" role="alert">La séance n’a pas pu être créée. Vérifiez les informations saisies.</p> : null}
      <form action={saveArcherTrainingSessionAction} className="v2-auth-form">
        <label htmlFor="training-date">Date de la séance</label>
        <input id="training-date" name="training_date" type="date" required />
        <label htmlFor="training-mode">Type d’entraînement</label>\n        <select id="training-mode" name="training_mode" defaultValue="individual" required><option value="individual">Entraînement individuel</option><option value="collective">Entraînement collectif</option></select>\n        <label htmlFor="training-title">Intitulé</label>
        <input id="training-title" name="title" minLength={2} maxLength={160} required placeholder="Ex. Entraînement du samedi matin" />
        <label htmlFor="training-location">Lieu (facultatif)</label>
        <input id="training-location" name="location" maxLength={240} placeholder="Terrain, parcours…" />
        <label htmlFor="training-duration">Durée en minutes (facultatif)</label>
        <input id="training-duration" name="duration_minutes" type="number" min={1} max={1440} />
        <label htmlFor="training-notes">Notes personnelles (facultatif)</label>
        <textarea id="training-notes" name="notes" maxLength={4000} rows={3} />
        <button type="submit">Créer la séance et configurer ses parcours</button>
      </form>
    </section>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ erreur?: string }> }) {
  return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement…</section>}><Content searchParams={searchParams} /></Suspense></main>;
}
