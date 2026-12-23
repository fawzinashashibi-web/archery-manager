"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { PersonalActivityRecord } from "@/lib/models";
import { deletePersonalActivityRecord, listPersonalActivityRecords } from "@/lib/data/personal-activity-service";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date inconnue" : date.toLocaleDateString("fr-FR");
}

function ArcherActivitiesPageContent() {
  const params = useParams<{ id: string }>();
  const archerProfileId = params.id;
  const [records, setRecords] = useState<PersonalActivityRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [resultCount, setResultCount] = useState(5);
  const refresh = useCallback(async () => setRecords(await listPersonalActivityRecords(archerProfileId)), [archerProfileId]);

  useEffect(() => {
    let active = true;
    listPersonalActivityRecords(archerProfileId).then((saved) => { if (active) setRecords(saved); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger Mes Activités."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [archerProfileId]);

  const years = useMemo(() => {
    const grouped = new Map<string, PersonalActivityRecord[]>();
    for (const record of records) {
      const parsed = new Date(record.activityStartsAt);
      const year = Number.isNaN(parsed.getTime()) ? "Date inconnue" : String(parsed.getFullYear());
      grouped.set(year, [...(grouped.get(year) ?? []), record]);
    }
    return [...grouped.entries()].sort(([a], [b]) => b.localeCompare(a));
  }, [records]);

  async function removeRecord(record: PersonalActivityRecord) {
    if (!window.confirm("Supprimer cette copie de Mes Activités ? La feuille source de l'entraînement ne sera pas modifiée.")) return;
    setDeletingId(record.id);
    setError("");
    try { await deletePersonalActivityRecord(archerProfileId, record.id); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Impossible de supprimer cette fiche personnelle."); }
    finally { setDeletingId(null); }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <Link href={`/archers/${archerProfileId}`} className="text-sm text-blue-700 hover:underline">← Retour à la fiche de l'archer</Link>
        <header className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-700">Fiche archer</p>
          <h1 className="mt-2 text-2xl font-bold">Mes Activités</h1>
          <p className="mt-2 text-sm text-slate-600">Ce registre contient uniquement les fiches que l'archer a volontairement sauvegardées après validation.</p>
          <nav className="mt-4 flex flex-wrap gap-2 border-b pb-3" aria-label="Rubriques des activités">
            <span className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white">Historique</span>
            <Link href={`/archers/${archerProfileId}/activites/graphiques`} className="rounded-lg border px-3 py-2 text-sm font-medium hover:bg-slate-50">Graphiques</Link>
            <span className="rounded-lg border px-3 py-2 text-sm text-slate-400" aria-disabled="true">Derniers résultats · à venir</span>
          </nav>
          <p className="mt-3 text-xs text-slate-500">Entraînements · Compétitions seront séparés dans leurs propres rubriques lorsque le module compétition sera activé.</p>
          <p className="mt-3 text-sm text-slate-500">{records.length} fiche(s) personnelle(s)</p>
        </header>
        {!loading && records.length > 0 && (
          <section className="rounded-xl bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">Derniers résultats</h2>
                <p className="mt-1 text-sm text-slate-500">Aperçu des fiches les plus récentes de Mes Activités.</p>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium">
                Nombre de résultats :
                <input type="number" min={1} max={50} step={1} value={resultCount}
                  onChange={(event) => {
                    const value = Number(event.target.value);
                    if (Number.isInteger(value) && value >= 1 && value <= 50) setResultCount(value);
                    else if (event.target.value === "") setResultCount(1);
                  }}
                  className="w-20 rounded-lg border px-3 py-2" />
              </label>
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {records.slice(0, resultCount).map((record) => (
                <Link key={record.id} href={`/archers/${archerProfileId}/activites/${record.id}`}
                  className="overflow-hidden rounded-xl border bg-slate-50 transition hover:border-blue-400 hover:shadow-sm">
                  <div className="flex items-center justify-between bg-slate-800 px-4 py-2 text-xs font-medium text-white">
                    <span>FEUILLE DE MARQUE</span><span>{formatDate(record.activityStartsAt)}</span>
                  </div>
                  <div className="p-4">
                    <p className="truncate text-sm font-semibold">{record.activityTitle}</p>
                    <p className="truncate text-xs text-slate-500">{record.courseName} · {record.shootingFormatName ?? "Format non précisé"}</p>
                    <div className="mt-3 flex items-end justify-between">
                      <span className="text-xs text-slate-500">{record.targetsShot} cibles · {record.arrowsShot} flèches</span>
                      <span className="text-3xl font-bold tabular-nums text-blue-800">{record.scoreTotal}<span className="ml-1 text-xs font-medium">pts</span></span>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </section>
        )}
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="rounded-xl bg-white p-6 text-slate-600">Chargement des fiches…</p>
          : records.length === 0 ? <section className="rounded-xl border border-dashed bg-white p-8 text-center">
            <h2 className="font-semibold">Aucune fiche enregistrée</h2>
            <p className="mt-2 text-sm text-slate-500">Après validation d'un entraînement, utilisez « Sauvegarder dans mes Activités » sur sa feuille de marque.</p>
          </section>
          : years.map(([year, yearRecords]) => (
            <section key={year} className="rounded-xl bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold">{year} <span className="text-sm font-normal text-slate-500">({yearRecords.length})</span></h2>
              <div className="mt-4 space-y-3">
                {yearRecords.map((record) => (
                  <article key={record.id} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4">
                    <div className="min-w-0">
                      <h3 className="font-semibold">{record.activityTitle} · {record.courseName}</h3>
                      <p className="mt-1 text-sm text-slate-600">{formatDate(record.activityStartsAt)} · {record.shootingFormatName ?? "Format non précisé"}</p>
                      <p className="mt-1 text-sm font-semibold">{record.scoreTotal} points · {record.targetsShot} cible(s) · {record.arrowsShot} flèche(s) · {record.spotCount} spot(s)</p>
                    </div>
                    <button type="button" onClick={() => void removeRecord(record)} disabled={deletingId === record.id} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-medium text-red-700 disabled:opacity-50">{deletingId === record.id ? "Suppression…" : "Supprimer"}</button>
                  </article>
                ))}
              </div>
            </section>
          ))}
      </div>
    </main>
  );
}


export default function ArcherActivitiesPage() {
  return <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Chargement…</main>}><ArcherActivitiesPageContent /></Suspense>;
}
