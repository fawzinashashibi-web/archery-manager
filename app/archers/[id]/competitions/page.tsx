"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ArcherCompetitionResult } from "@/lib/data/archer-competition-result-service";
import { deleteCompetitionResultForArcher, deleteCompetitionScoreSheetForArcher, listCompetitionResultsForArcher } from "@/lib/data/archer-competition-result-service";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date indisponible" : date.toLocaleDateString("fr-FR");
}

const statusLabel: Record<ArcherCompetitionResult["officialScore"]["status"], string> = {
  received: "Reçu",
  verified: "Vérifié",
  validated: "Validé",
  disputed: "Contesté",
  corrected: "Corrigé",
};

function ArcherCompetitionResultsContent() {
  const params = useParams<{ id: string }>();
  const archerProfileId = params.id;
  const [results, setResults] = useState<ArcherCompetitionResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(async () => setResults(await listCompetitionResultsForArcher(archerProfileId)), [archerProfileId]);

  useEffect(() => {
    let active = true;
    listCompetitionResultsForArcher(archerProfileId)
      .then((items) => { if (active) setResults(items); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les résultats de compétition."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [archerProfileId]);

  async function removeSourceSheet(record: ArcherCompetitionResult, sheetId: string) {
    if (!window.confirm("Retirer cette feuille de marque de votre compte ? La feuille originale restera conservée chez l'organisateur.")) return;
    setDeletingId(sheetId);
    setError("");
    try {
      await deleteCompetitionScoreSheetForArcher(archerProfileId, sheetId);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de retirer cette feuille de votre compte.");
    } finally {
      setDeletingId("");
    }
  }

  async function removeResult(record: ArcherCompetitionResult) {
    if (!window.confirm("Retirer ce résultat et toutes ses feuilles de marque de votre compte personnel ? Le résultat officiel et les feuilles originales resteront conservés chez l'organisateur de la compétition.")) return;
    setDeletingId(record.officialScore.id);
    setError("");
    try {
      await deleteCompetitionResultForArcher(archerProfileId, record.officialScore.id);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de retirer ce résultat de votre compte.");
    } finally {
      setDeletingId("");
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <Link href={`/archers/${archerProfileId}`} className="text-sm text-blue-700 hover:underline">← Retour à la fiche de l&apos;archer</Link>
        <header className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-700">Compte de l&apos;archer</p>
          <h1 className="mt-2 text-2xl font-bold">Mes compétitions</h1>
          <p className="mt-2 text-sm text-slate-600">Vous pouvez retirer une feuille de marque ou le résultat complet de votre compte sans modifier les archives de l&apos;organisateur.</p>
          <p className="mt-3 text-sm text-slate-500">{results.length} résultat(s)</p>
        </header>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="rounded-xl bg-white p-6 text-slate-600">Chargement des résultats…</p>
          : results.length === 0 ? <section className="rounded-xl border border-dashed bg-white p-8 text-center">
            <h2 className="font-semibold">Aucun résultat de compétition dans votre compte</h2>
            <p className="mt-2 text-sm text-slate-500">Les résultats apparaîtront ici après leur validation par l&apos;organisateur.</p>
          </section>
          : <section className="space-y-3">
            {results.map((record) => (
              <article key={record.officialScore.id} className="rounded-xl bg-white p-5 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{statusLabel[record.officialScore.status]}</p>
                    <h2 className="mt-1 font-semibold">{record.activityTitle}</h2>
                    <p className="mt-1 text-sm text-slate-600">{record.courseName} · {formatDate(record.activityStartsAt)}</p>
                    <p className="mt-2 text-sm font-semibold">{record.officialScore.officialScore} points · {record.officialScore.spotCount} spot(s)</p>
                    <p className="mt-1 text-xs text-slate-500">{record.sourceSheets.length} feuille(s) de marque visible(s) dans votre compte</p>
                  </div>
                  <button type="button" onClick={() => void removeResult(record)} disabled={deletingId === record.officialScore.id}
                    className="shrink-0 rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">
                    {deletingId === record.officialScore.id ? "Suppression…" : "Supprimer le résultat"}
                  </button>
                </div>
                {record.sourceSheets.length > 0 && (
                  <div className="mt-4 space-y-2 border-t pt-3">
                    {record.sourceSheets.map((sheet) => (
                      <div key={sheet.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-slate-50 px-3 py-2 text-sm">
                        <span>{sheet.markingRole === "countermarker" ? "Feuille du contre-marqueur" : sheet.markingRole === "marker" ? "Feuille du marqueur" : "Feuille de marque"}</span>
                        <button type="button" onClick={() => void removeSourceSheet(record, sheet.id)} disabled={deletingId === sheet.id}
                          className="text-xs font-semibold text-red-700 underline disabled:opacity-50">
                          {deletingId === sheet.id ? "Suppression…" : "Retirer cette feuille"}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            ))}
          </section>}
      </div>
    </main>
  );
}

export default function ArcherCompetitionResultsPage() {
  return <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Chargement…</main>}><ArcherCompetitionResultsContent /></Suspense>;
}
