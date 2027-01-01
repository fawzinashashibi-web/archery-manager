"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { PersonalActivityRecord } from "@/lib/models";
import { listPersonalActivityRecords } from "@/lib/data/personal-activity-service";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date inconnue" : date.toLocaleDateString("fr-FR");
}

function LatestTrainingResultsContent() {
  const params = useParams<{ id: string }>();
  const archerProfileId = params.id;
  const [records, setRecords] = useState<PersonalActivityRecord[]>([]);
  const [resultCount, setResultCount] = useState(5);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    listPersonalActivityRecords(archerProfileId)
      .then((items) => { if (active) setRecords(items); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les résultats personnels."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [archerProfileId]);

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <Link href={`/archers/${archerProfileId}/activites`} className="text-sm text-blue-700 hover:underline">← Retour à l&apos;historique des activités</Link>
        <header className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-700">Mes Activités · Entraînements</p>
          <h1 className="mt-2 text-2xl font-bold">Derniers résultats</h1>
          <p className="mt-2 text-sm text-slate-600">Choisissez le nombre de fiches récentes à afficher. Sélectionnez une vignette pour ouvrir la copie personnelle de la feuille de marque.</p>
          <nav className="mt-4 flex flex-wrap gap-2 border-b pb-3" aria-label="Rubriques des activités">
            <Link href={`/archers/${archerProfileId}/activites`} className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50">Historique</Link>
            <span className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white">Derniers résultats</span>
            <Link href={`/archers/${archerProfileId}/activites/graphiques`} className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50">Graphiques</Link>
          </nav>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <label htmlFor="result-count" className="text-sm font-semibold">Nombre de résultats :</label>
            <input id="result-count" type="number" min={1} max={50} step={1} value={resultCount}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (Number.isInteger(value) && value >= 1 && value <= 50) setResultCount(value);
                else if (event.target.value === "") setResultCount(1);
              }}
              className="w-24 rounded-lg border bg-white px-3 py-2" />
            <span className="text-sm text-slate-500">{Math.min(resultCount, records.length)} résultat(s) affiché(s) sur {records.length}</span>
          </div>
        </header>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="rounded-xl bg-white p-6">Chargement des résultats…</p>
          : records.length === 0 ? <section className="rounded-xl border border-dashed bg-white p-8 text-center">
            <h2 className="font-semibold">Aucun résultat personnel</h2>
            <p className="mt-2 text-sm text-slate-500">Les feuilles apparaîtront ici après leur sauvegarde volontaire dans Mes Activités.</p>
          </section>
          : <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {records.slice(0, resultCount).map((record) => (
              <Link key={record.id} href={`/archers/${archerProfileId}/activites/${record.id}`}
                className="overflow-hidden rounded-xl border bg-white shadow-sm transition hover:border-blue-400 hover:shadow-md">
                <div className="flex items-center justify-between bg-slate-800 px-4 py-2 text-xs font-semibold tracking-wide text-white">
                  <span>FEUILLE DE MARQUE</span><span>{formatDate(record.activityStartsAt)}</span>
                </div>
                <div className="p-5">
                  <p className="truncate font-semibold">{record.activityTitle}</p>
                  <p className="mt-1 truncate text-sm text-slate-600">{record.courseName}</p>
                  <p className="mt-1 truncate text-xs text-slate-500">{record.shootingFormatName ?? "Format non précisé"}</p>
                  <div className="mt-5 flex items-end justify-between border-t pt-3">
                    <span className="text-xs text-slate-500">{record.targetsShot} cibles · {record.arrowsShot} flèches</span>
                    <span className="text-3xl font-bold tabular-nums text-blue-800">{record.scoreTotal}<span className="ml-1 text-xs font-medium">pts</span></span>
                  </div>
                </div>
              </Link>
            ))}
          </section>}
      </div>
    </main>
  );
}

export default function LatestTrainingResultsPage() {
  return <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Chargement…</main>}><LatestTrainingResultsContent /></Suspense>;
}
