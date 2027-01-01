"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity } from "@/lib/models";
import {
  deleteTrainingActivityForArcher,
  listTrainingActivitiesForArcher,
  type ArcherTrainingActivitySummary,
} from "@/lib/data/activity-service";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date indisponible" : date.toLocaleString("fr-FR");
}

function ArcherTrainingActivitiesContent() {
  const params = useParams<{ id: string }>();
  const archerProfileId = params.id;
  const [records, setRecords] = useState<ArcherTrainingActivitySummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState("");
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    setRecords(await listTrainingActivitiesForArcher(archerProfileId));
  }, [archerProfileId]);

  useEffect(() => {
    let active = true;
    listTrainingActivitiesForArcher(archerProfileId)
      .then((items) => { if (active) setRecords(items); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les entraînements."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [archerProfileId]);

  async function removeActivity(record: ArcherTrainingActivitySummary) {
    const wholeIndividual = record.activity.type === "individual_training";
    const message = wholeIndividual
      ? "Supprimer définitivement cet entraînement individuel, son parcours, vos feuilles de marque et tous les tirs associés ?"
      : "Supprimer votre participation à cet entraînement collectif, vos feuilles de marque et vos tirs ? La séance commune et les données des autres archers seront conservées.";
    if (!window.confirm(message)) return;
    setDeletingId(record.activity.id);
    setError("");
    try {
      await deleteTrainingActivityForArcher(archerProfileId, record.activity.id);
      await refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de supprimer cet entraînement.");
    } finally {
      setDeletingId("");
    }
  }

  const activityTypeLabel = (activity: Activity) => activity.type === "individual_training"
    ? "Entraînement individuel"
    : activity.type === "open_training" ? "Entraînement Open" : "Entraînement collectif";

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <Link href={`/archers/${archerProfileId}`} className="text-sm text-blue-700 hover:underline">← Retour à la fiche de l&apos;archer</Link>
        <header className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-700">Compte de l&apos;archer</p>
          <h1 className="mt-2 text-2xl font-bold">Mes entraînements</h1>
          <p className="mt-2 text-sm text-slate-600">Vous pouvez supprimer un entraînement individuel complet ou retirer uniquement votre participation à un entraînement collectif. Les feuilles et tirs des autres archers ne sont jamais supprimés.</p>
          <p className="mt-3 text-sm text-slate-500">{records.length} séance(s)</p>
        </header>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="rounded-xl bg-white p-6 text-slate-600">Chargement des entraînements…</p>
          : records.length === 0 ? <section className="rounded-xl border border-dashed bg-white p-8 text-center">
            <h2 className="font-semibold">Aucun entraînement dans votre compte</h2>
            <p className="mt-2 text-sm text-slate-500">Les séances auxquelles vous avez participé apparaîtront ici.</p>
          </section>
          : <section className="space-y-3">
            {records.map((record) => (
              <article key={record.activity.id} className="flex flex-col gap-3 rounded-xl bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{activityTypeLabel(record.activity)}</p>
                  <h2 className="mt-1 font-semibold">{record.activity.title}</h2>
                  <p className="mt-1 text-sm text-slate-600">{formatDate(record.activity.startsAt)} · {record.scoreSheetCount} feuille(s) de marque</p>
                  {record.activity.location && <p className="mt-1 text-sm text-slate-500">{record.activity.location}</p>}
                </div>
                <div className="flex shrink-0 flex-wrap gap-2">
                  <Link href={`/activites/${record.activity.id}`} className="rounded-lg border px-3 py-2 text-sm font-medium hover:bg-slate-50">Consulter</Link>
                  <button type="button" onClick={() => void removeActivity(record)} disabled={deletingId === record.activity.id}
                    className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">
                    {deletingId === record.activity.id ? "Suppression…" : "Supprimer"}
                  </button>
                </div>
              </article>
            ))}
          </section>}
      </div>
    </main>
  );
}

export default function ArcherTrainingActivitiesPage() {
  return <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Chargement…</main>}><ArcherTrainingActivitiesContent /></Suspense>;
}
