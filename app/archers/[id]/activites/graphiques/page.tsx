"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { PersonalActivityRecord } from "@/lib/models";
import { listPersonalActivityRecords } from "@/lib/data/personal-activity-service";

const width = 900;
const height = 420;
const margin = { top: 28, right: 36, bottom: 76, left: 76 };

function dateLabel(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date inconnue" : date.toLocaleDateString("fr-FR");
}

function ArcherActivityChartsPageContent() {
  const params = useParams<{ id: string }>();
  const archerProfileId = params.id;
  const [records, setRecords] = useState<PersonalActivityRecord[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    listPersonalActivityRecords(archerProfileId)
      .then((items) => { if (active) setRecords(items); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les fiches personnelles."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [archerProfileId]);

  const selected = useMemo(
    () => records.filter((record) => selectedIds.includes(record.id)).sort((a, b) => a.activityStartsAt.localeCompare(b.activityStartsAt)),
    [records, selectedIds],
  );
  const points = useMemo(() => {
    const datedRecords = selected
      .map((record) => ({ record, timestamp: new Date(record.activityStartsAt).getTime() }))
      .filter((item) => Number.isFinite(item.timestamp))
      .sort((a, b) => a.timestamp - b.timestamp);
    if (!datedRecords.length) return [];
    const minDate = datedRecords[0].timestamp;
    const maxDate = datedRecords[datedRecords.length - 1].timestamp;
    const maxScore = Math.max(1, ...datedRecords.map(({ record }) => record.scoreTotal));
    const plotWidth = width - margin.left - margin.right;
    const plotHeight = height - margin.top - margin.bottom;
    return datedRecords.map(({ record, timestamp }, index) => {
      const x = datedRecords.length <= 1 || minDate === maxDate
        ? margin.left + plotWidth / 2
        : margin.left + ((timestamp - minDate) / (maxDate - minDate)) * plotWidth;
      const y = margin.top + plotHeight - (record.scoreTotal / maxScore) * plotHeight;
      return { x, y, record, index };
    });
  }, [selected]);

  function toggle(id: string) {
    setSelectedIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id]);
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <Link href={`/archers/${archerProfileId}/activites`} className="text-sm text-blue-700 hover:underline">← Retour à Mes Activités</Link>
        <header className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-700">Mes Activités · Entraînements</p>
          <h1 className="mt-2 text-2xl font-bold">Graphiques de progression</h1>
          <p className="mt-2 text-sm text-slate-600">Sélectionnez les fiches de votre registre personnel à comparer. Chaque point représente le score d&apos;une fiche à sa date.</p>
          <nav className="mt-4 flex flex-wrap gap-2 border-b pb-3" aria-label="Rubriques des activités">
            <Link href={`/archers/${archerProfileId}/activites`} className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50">Historique</Link>
            <Link href={`/archers/${archerProfileId}/activites/derniers-resultats`} className="rounded-lg border px-3 py-2 text-sm hover:bg-slate-50">Derniers résultats</Link>
            <span className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white">Graphiques</span>
          </nav>
        </header>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="rounded-xl bg-white p-6">Chargement…</p>
          : records.length === 0 ? <section className="rounded-xl border border-dashed bg-white p-8 text-center">
            <h2 className="font-semibold">Aucune fiche dans Mes Activités</h2>
            <p className="mt-2 text-sm text-slate-500">Les fiches apparaîtront ici après leur sauvegarde volontaire dans le registre personnel.</p>
          </section>
          : <section className="rounded-xl bg-white p-5 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-semibold">Fiches à inclure dans le graphique</h2>
              <p className="text-sm text-slate-500">{selected.length} sélectionnée(s) sur {records.length}</p>
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {records.map((record) => (
                <label key={record.id} className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 hover:bg-slate-50">
                  <input type="checkbox" checked={selectedIds.includes(record.id)} onChange={() => toggle(record.id)} className="mt-1" />
                  <span className="min-w-0">
                    <span className="block text-sm font-medium">{record.activityTitle} · {record.courseName}</span>
                    <span className="mt-1 block text-xs text-slate-500">{dateLabel(record.activityStartsAt)} · {record.scoreTotal} points</span>
                    <span className="block text-xs text-slate-500">{record.shootingFormatName ?? "Format non précisé"}</span>
                  </span>
                </label>
              ))}
            </div>
            {selected.length > 0 && (
              <div className="mt-6 border-t pt-5">
                <h2 className="font-semibold">Score = f(date)</h2>
                <div className="mt-3 overflow-x-auto">
                  <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Graphique des scores en fonction des dates" className="min-w-[680px] w-full">
                    <line x1={margin.left} y1={margin.top} x2={margin.left} y2={height-margin.bottom} stroke="currentColor" opacity="0.5" />
                    <line x1={margin.left} y1={height-margin.bottom} x2={width-margin.right} y2={height-margin.bottom} stroke="currentColor" opacity="0.5" />
                    <text x="20" y={height/2} transform={`rotate(-90 20 ${height/2})`} fontSize="13" fill="currentColor">Score (points)</text>
                    <text x={width/2} y={height-16} textAnchor="middle" fontSize="13" fill="currentColor">Date</text>
                    {points.length > 1 && <polyline points={points.map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke="#2563eb" strokeWidth="2.5" />}
                    {points.map((point) => (
                      <g key={point.record.id}>
                        <circle cx={point.x} cy={point.y} r="6" fill="#2563eb" />
                        <text x={point.x} y={point.y-12} textAnchor="middle" fontSize="12" fill="currentColor">{point.record.scoreTotal}</text>
                        <text x={point.x} y={height-margin.bottom+22} textAnchor="middle" fontSize="11" fill="currentColor">{dateLabel(point.record.activityStartsAt)}</text>
                      </g>
                    ))}
                  </svg>
                </div>
                <p className="mt-2 text-xs text-slate-500">Les fiches datées sont affichées dans l&apos;ordre chronologique. Les fiches dont la date est invalide restent dans le registre mais ne peuvent pas être placées sur l&apos;axe des dates. Les scores ne sont pas normalisés entre les formats : le graphique reprend les points enregistrés sur chaque fiche.</p>
              </div>
            )}
          </section>}
      </div>
    </main>
  );
}


export default function ArcherActivityChartsPage() {
  return <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Chargement…</main>}><ArcherActivityChartsPageContent /></Suspense>;
}
