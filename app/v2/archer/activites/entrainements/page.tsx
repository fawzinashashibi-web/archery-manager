import Link from "next/link";
import { Suspense } from "react";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";

async function Content() {
  await connection();
  await requireCurrentAccount();
  return (
    <section className="v2-auth-card v2-account-card">
      <Link className="v2-auth-brand" href="/v2/archer/activites">← Retour à mes activités</Link>
      <p className="v2-eyebrow">ESPACE ARCHER · ACTIVITÉS</p>
      <h1>Entraînements</h1>
      <p className="v2-auth-intro">Consultez votre journal ou préparez une nouvelle séance. Chaque séance possède ses propres parcours et sa configuration de tir.</p>
      <div className="v2-org-list">
        <article className="v2-org-card">
          <h2>Journal</h2>
          <p>Retrouvez les entraînements passés et les séances en cours, leurs parcours, leurs feuilles de marque et vos résultats.</p>
          <Link className="v2-org-edit-link" href="/v2/archer/activites/entrainements/journal">Ouvrir le journal →</Link>
        </article>
        <article className="v2-org-card">
          <h2>Créer un Entraînement</h2>
          <p>Créez une séance, puis définissez un ou plusieurs parcours et leur composition de cibles.</p>
          <Link className="v2-org-edit-link" href="/v2/archer/activites/entrainements/creer">Créer un entraînement →</Link>
        </article>
      </div>
    </section>
  );
}

export default function Page() {
  return <main className="v2-shell v2-auth-shell"><Suspense fallback={<section className="v2-auth-card">Chargement…</section>}><Content /></Suspense></main>;
}
