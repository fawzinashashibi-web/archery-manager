import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { saveArcherTrainingSessionAction } from "../../../training-actions";

async function Content({ searchParams }: { searchParams: Promise<{ erreur?: string; etape?: string }> }) {
  await connection();
  await requireCurrentAccount();
  const query = await searchParams;
  return (
    <section className="v2-auth-card v2-account-card">
      <Link className="v2-auth-brand" href="/v2/archer/activites/entrainements">← Retour aux entraînements</Link>
      <p className="v2-eyebrow">ESPACE ARCHER · NOUVELLE SÉANCE</p>
      <h1>Créer un Entraînement</h1>
      <p className="v2-auth-intro">Créez une séance à la fois. Renseignez ses dates prévues de début et de fin ; vous pourrez ensuite définir un ou plusieurs parcours et leur composition de cibles.</p>
      {query.erreur === "entrainement" ? <p className="v2-auth-error" role="alert">{query.etape === "mode" ? "La séance a été enregistrée, mais son mode individuel/collectif n’a pas pu être appliqué." : query.etape === "enregistrement" ? "L’enregistrement de la séance a échoué. Consultez le terminal de développement pour le détail technique." : "La séance n’a pas pu être créée. Vérifiez les informations saisies."}</p> : null}
      <form action={saveArcherTrainingSessionAction} className="v2-auth-form">
        <label htmlFor="training-start">Date et heure de début</label>
        <input id="training-start" name="starts_at" type="datetime-local" required />
        <label htmlFor="training-end">Date et heure de fin prévue (facultatif)</label>
        <input id="training-end" name="ends_at" type="datetime-local" />
        <label htmlFor="training-mode">Type d’entraînement</label>
        <select id="training-mode" name="training_mode" defaultValue="individual" required><option value="individual">Entraînement individuel</option><option value="collective">Entraînement collectif</option></select>
        <label htmlFor="training-title">Intitulé</label>
        <input id="training-title" name="title" minLength={2} maxLength={160} required placeholder="Ex. Entraînement du samedi matin" />
        <label htmlFor="training-location">Lieu (facultatif)</label>
        <input id="training-location" name="location" maxLength={240} placeholder="Terrain, parcours…" />
        <label htmlFor="training-notes">Notes personnelles (facultatif)</label>
        <textarea id="training-notes" name="notes" maxLength={4000} rows={3} />
        <button type="submit">Créer la séance et configurer ses parcours</button>
      </form>
    </section>
  );
}

export default function Page({ searchParams }: { searchParams: Promise<{ erreur?: string; etape?: string }> }) {
  return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement…</section>}><Content searchParams={searchParams} /></Suspense></main>;
}
