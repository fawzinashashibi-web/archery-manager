"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { Activity } from "@/lib/models";
import { deleteTrainingActivity, listActivities } from "@/lib/data/activity-service";

const activityTypeLabels: Record<string, string> = {
  individual_training: "Entraînement individuel",
  collective_training: "Entraînement collectif",
  open_training: "Entraînement ouvert (historique)",
  competition: "Compétition officielle (historique)",
  friendly_competition: "Compétition amicale (historique)",
};

const statusLabels: Record<string, string> = {
  planned: "Prévu",
  open: "Ouvert",
  in_progress: "En cours",
  completed: "Terminé",
  cancelled: "Annulé",
};

function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date non renseignée";
  return date.toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" });
}

export default function ActivitiesPage() {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState("");

  const loadActivities = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setActivities(await listActivities());
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Impossible de charger les entraînements.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const result = await listActivities();
        if (active) setActivities(result);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger les entraînements.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    const handleFocus = () => { void loadActivities(); };
    window.addEventListener("focus", handleFocus);
    return () => {
      active = false;
      window.removeEventListener("focus", handleFocus);
    };
  }, [loadActivities]);

  async function removeActivity(activity: Activity) {
    if (!window.confirm(`Supprimer définitivement « ${activity.title} » et toutes les participations, feuilles de marque et données de tir associées ? Cette action ne peut pas être annulée.`)) return;
    setDeletingId(activity.id);
    setError("");
    try {
      await deleteTrainingActivity(activity.id);
      await loadActivities();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de supprimer cette séance.");
    } finally {
      setDeletingId("");
    }
  }

  const trainingActivities = activities.filter((activity) =>
    activity.type === "individual_training" || activity.type === "collective_training" || activity.type === "open_training",
  );
  const archivedOtherActivities = activities.filter((activity) =>
    activity.type === "competition" || activity.type === "friendly_competition",
  );

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-6xl">
        <Link href="/" className="text-sm text-slate-500 hover:text-slate-900">← Retour au tableau de bord</Link>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Entraînements</h1>
            <p className="mt-2 text-slate-500">Gérez les séances individuelles et collectives enregistrées sur cet appareil.</p>
          </div>
          <Link href="/activites/nouvelle" className="rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400">+ Nouvel entraînement</Link>
        </div>

        <section className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-3">
          <div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Entraînements</p><p className="mt-2 text-3xl font-bold">{trainingActivities.length}</p></div>
          <div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Individuels</p><p className="mt-2 text-3xl font-bold">{trainingActivities.filter((item) => item.type === "individual_training").length}</p></div>
          <div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Collectifs</p><p className="mt-2 text-3xl font-bold">{trainingActivities.filter((item) => item.type === "collective_training").length}</p></div>
        </section>

        {error && <div role="alert" className="mt-6 rounded-lg bg-red-50 p-4 text-sm text-red-800">{error}</div>}
        <section className="mt-8">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Séances enregistrées</h2>
            <button type="button" onClick={() => void loadActivities()} disabled={loading} className="text-sm font-medium text-amber-800 underline disabled:opacity-50">Actualiser</button>
          </div>
          {loading ? (
            <p className="mt-4 rounded-xl bg-white p-6 text-sm text-slate-500">Chargement des entraînements…</p>
          ) : trainingActivities.length === 0 ? (
            <div className="mt-4 rounded-xl bg-white p-8 text-center shadow-sm">
              <div className="text-4xl">🏹</div>
              <p className="mt-4 font-medium">Aucun entraînement enregistré pour le moment.</p>
              <p className="mt-2 text-sm text-slate-500">Créez une séance individuelle ou collective pour commencer.</p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {trainingActivities.map((activity) => (
                <article key={activity.id} className="rounded-xl bg-white p-6 shadow-sm transition hover:shadow-md">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <Link href={`/activites/${activity.id}`} className="min-w-0 flex-1">
                      <h3 className="text-lg font-semibold">{activity.title}</h3>
                      <p className="mt-1 text-sm text-amber-700">{activityTypeLabels[activity.type] ?? activity.type}</p>
                      <p className="mt-3 text-sm text-slate-500">{formatDate(activity.startsAt)}</p>
                      {activity.location && <p className="mt-1 text-sm text-slate-500">📍 {activity.location}</p>}
                      {activity.description && <p className="mt-3 text-sm text-slate-600">{activity.description}</p>}
                    </Link>
                    <div className="flex shrink-0 flex-wrap items-center gap-3">
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">{statusLabels[activity.status] ?? activity.status}</span>
                      <Link href={`/activites/${activity.id}`} className="text-sm font-medium text-amber-700">Consulter →</Link>
                      <button type="button" onClick={() => void removeActivity(activity)} disabled={deletingId === activity.id}
                        className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">
                        {deletingId === activity.id ? "Suppression…" : "Supprimer"}
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {archivedOtherActivities.length > 0 && (
          <section className="mt-10 rounded-xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="font-semibold text-slate-800">Autres activités conservées</h2>
            <p className="mt-1 text-sm text-slate-600">Les anciennes compétitions restent conservées après migration. Leur gestion sera reprise en V2.</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-700">
              {archivedOtherActivities.map((activity) => <li key={activity.id}>{activity.title} — {formatDate(activity.startsAt)}</li>)}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
