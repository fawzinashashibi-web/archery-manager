export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { deleteSharedArcherActivityScorecardCopyAction } from "@/app/v2/archer/shared-scorecard-actions";

type CopySummary = {
  id: string;
  created_at: string;
  session_title: string;
  training_date: string;
  course_name: string;
  participant_name: string;
};

export default async function SharedScorecardsPage({ searchParams }: { searchParams: Promise<{ erreur?: string; supprime?: string }> }) {
  await connection();
  await requireCurrentAccount();
  const query = await searchParams;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_archer_activity_scorecard_copies");
  if (error || !Array.isArray(data)) notFound();
  const copies = data as CopySummary[];

  return (
    <main className="v2-shell v2-auth-shell">
      <section className="v2-auth-card v2-account-card">
        <Link className="v2-auth-brand" href="/v2/archer/activites">← Mes activités</Link>
        <p className="v2-eyebrow">ESPACE ARCHER · ACTIVITÉS</p>
        <h1>Fiches de marque partagées</h1>
        <p className="v2-auth-intro">Les fiches ajoutées ici sont vos copies personnelles indépendantes de la fiche originale du marqueur.</p>
        {query.supprime === "1" ? <p className="v2-auth-success" role="status">La copie personnelle a été supprimée.</p> : null}
        {query.erreur === "suppression" ? <p className="v2-auth-error" role="alert">La fiche n’a pas pu être supprimée. Actualisez la page et réessayez.</p> : null}
        {copies.length === 0 ? (
          <div className="v2-org-empty">
            <h2>Aucune fiche partagée</h2>
            <p>Lorsqu’un autre marqueur vous proposera une fiche, vous pourrez l’ajouter ici depuis vos notifications.</p>
          </div>
        ) : (
          <div className="v2-org-list">
            {copies.map((copy) => (
              <article className="v2-org-card" key={copy.id}>
                <h2>{copy.session_title}</h2>
                <p>{new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "UTC" }).format(new Date(copy.training_date + "T12:00:00Z"))}</p>
                <p>{copy.course_name} · {copy.participant_name}</p>
                <div className="mt-2 flex flex-wrap items-center gap-3"><Link className="v2-org-edit-link" href={"/v2/archer/activites/entrainements/partagees/" + copy.id + "?copie=1"}>Consulter, télécharger ou imprimer →</Link><form action={deleteSharedArcherActivityScorecardCopyAction}><input type="hidden" name="copy_id" value={copy.id}/><button type="submit" className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700">Supprimer ma copie</button></form></div>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
