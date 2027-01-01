"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  deleteTrainingScoreSheetForArcher,
  listValidatedTrainingScoreSheetsForArcher,
  type ArcherAvailableTrainingScoreSheet,
} from "@/lib/data/score-sheet-service";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date indisponible" : date.toLocaleDateString("fr-FR");
}

function ArcherScoreSheetsContent() {
  const params = useParams<{ id: string }>();
  const archerProfileId = params.id;
  const [records, setRecords] = useState<ArcherAvailableTrainingScoreSheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    setRecords(await listValidatedTrainingScoreSheetsForArcher(archerProfileId));
  }, [archerProfileId]);

  useEffect(() => {
    let active = true;
    listValidatedTrainingScoreSheetsForArcher(archerProfileId)
      .then((items) => { if (active) setRecords(items); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les feuilles."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [archerProfileId]);

  async function removeSheet(record: ArcherAvailableTrainingScoreSheet) {
    if (!window.confirm("Supprimer définitivement cette feuille d'entraînement du compte de l'archer ? Les tirs et son éventuelle copie dans Mes Activités seront également supprimés.")) return;
    setDeletingId(record.sheet.id);
    setError("");
    try {
      await deleteTrainingScoreSheetForArcher(archerProfileId, record.sheet.id);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de supprimer cette feuille.");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link href={`/archers/${archerProfileId}`} className="text-sm text-blue-700 hover:underline">← Retour à la fiche de l&apos;archer</Link>
          <h1 className="mt-2 text-2xl font-bold">Mes feuilles d&apos;entraînement</h1>
          <p className="mt-1 text-sm text-slate-600">Feuilles clôturées et validées par le marqueur, disponibles dans le compte de l&apos;archer.</p>
        </div>
        <Link href={`/archers/${archerProfileId}/activites`} className="rounded-lg border px-3 py-2 text-sm font-medium hover:bg-slate-50">Mes Activités</Link>
      </div>

      {error && <p role="alert" className="rounded-lg border border-red-300 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {loading ? <p className="text-sm text-slate-500">Chargement des feuilles…</p>
        : records.length === 0
          ? <div className="rounded-xl border border-dashed p-8 text-center"><p className="font-semibold">Aucune feuille validée disponible</p><p className="mt-2 text-sm text-slate-500">Les feuilles apparaîtront ici après leur clôture et validation par le marqueur.</p></div>
          : <div className="space-y-3">
            {records.map((record) => (
              <article key={record.sheet.id} className="flex flex-col gap-3 rounded-xl border bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-semibold">{record.activityTitle}</p>
                  <p className="mt-1 text-sm text-slate-600">{record.courseName} · {formatDate(record.sheet.completedAt ?? record.sheet.updatedAt ?? record.sheet.createdAt)}</p>
                  <p className="mt-2 text-sm font-medium">{record.sheet.scoreTotal ?? 0} points · {record.sheet.spotCount ?? 0} spot(s)</p>
                  <p className="text-xs text-slate-500">{record.sheet.targetsShot ?? 0} cible(s) tirée(s) · {record.sheet.arrowsShot ?? 0} flèche(s) tirée(s)</p>
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Link href={`/activites/${record.sheet.activityId}/feuilles-de-marque/${record.sheet.id}`} className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-800">Consulter</Link>
                  <button type="button" onClick={() => void removeSheet(record)} disabled={deletingId === record.sheet.id} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">{deletingId === record.sheet.id ? "Suppression…" : "Supprimer"}</button>
                </div>
              </article>
            ))}
          </div>}
    </main>
  );
}

export default function ArcherScoreSheetsPage() {
  return <Suspense fallback={<main className="mx-auto max-w-4xl p-6"><p className="text-slate-500">Chargement des feuilles…</p></main>}><ArcherScoreSheetsContent /></Suspense>;
}
