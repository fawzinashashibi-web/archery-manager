"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type Activity = {
  id: string;
  title: string;
  type: string;
  description?: string;
  location?: string;
  startsAt: string;
  endsAt?: string;
  status: string;
  scoringEnabled: boolean;
};

const activityTypeLabels: Record<string, string> = {
  individual_training: "Entraînement individuel",
  collective_training: "Entraînement collectif",
  open_training: "Entraînement ouvert",
  competition: "Compétition officielle",
  friendly_competition: "Compétition amicale",
};

export default function ActivitiesPage() {
  const [activities, setActivities] = useState<Activity[]>([]);

  useEffect(() => {
    const storedActivities = localStorage.getItem(
      "archery-manager-activities"
    );

    if (storedActivities) {
      try {
        setActivities(JSON.parse(storedActivities));
      } catch {
        setActivities([]);
      }
    }
  }, []);

  function formatDate(date: string) {
    if (!date) return "Date non renseignée";

    return new Date(date).toLocaleString("fr-FR", {
      dateStyle: "long",
      timeStyle: "short",
    });
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-6xl">
        <Link
          href="/"
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← Retour au tableau de bord
        </Link>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Activités</h1>
            <p className="mt-2 text-slate-500">
              Gestion des entraînements et des compétitions.
            </p>
          </div>

          <Link
            href="/activites/nouvelle"
            className="rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400"
          >
            + Nouvelle activité
          </Link>
        </div>

        <section className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Toutes les activités</p>
            <p className="mt-2 text-3xl font-bold">{activities.length}</p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Entraînements</p>
            <p className="mt-2 text-3xl font-bold">
              {activities.filter((activity) =>
                activity.type.includes("training")
              ).length}
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 shadow-sm">
            <p className="text-sm text-slate-500">Compétitions</p>
            <p className="mt-2 text-3xl font-bold">
              {activities.filter((activity) =>
                activity.type.includes("competition")
              ).length}
            </p>
          </div>
        </section>

        <section className="mt-8">
          <h2 className="text-xl font-semibold">Activités enregistrées</h2>

          {activities.length === 0 ? (
            <div className="mt-4 rounded-xl bg-white p-8 text-center shadow-sm">
              <div className="text-4xl">🏹</div>
              <p className="mt-4 font-medium">
                Aucune activité enregistrée pour le moment.
              </p>
              <p className="mt-2 text-sm text-slate-500">
                Utilise le bouton « Nouvelle activité » pour commencer.
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-4">
              {activities.map((activity) => (
                <Link
                  key={activity.id}
                  href={`/activites/${activity.id}`}
                  className="block rounded-xl bg-white p-6 shadow-sm transition hover:shadow-md"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <h3 className="text-lg font-semibold">
                        {activity.title}
                      </h3>

                      <p className="mt-1 text-sm text-amber-700">
                        {activityTypeLabels[activity.type] || activity.type}
                      </p>

                      <p className="mt-3 text-sm text-slate-500">
                        {formatDate(activity.startsAt)}
                      </p>

                      {activity.location && (
                        <p className="mt-1 text-sm text-slate-500">
                          📍 {activity.location}
                        </p>
                      )}

                      {activity.description && (
                        <p className="mt-3 text-sm text-slate-600">
                          {activity.description}
                        </p>
                      )}
                    </div>

                    <span className="text-sm font-medium text-amber-600">
                      Consulter →
                    </span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
