export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";

type CopySummary = {
  id: string;
  created_at: string;
  session_title: string;
  training_date: string;
  course_name: string;
  participant_name: string;
};

export default async function SharedScorecardsPage() {
  await connection();
  await requireCurrentAccount();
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
                <Link className="v2-org-edit-link" href={"/v2/archer/activites/entrainements/partagees/" + copy.id + "?copie=1"}>Consulter, télécharger ou imprimer →</Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
