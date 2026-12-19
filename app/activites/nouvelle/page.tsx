"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type ActivityType =
  | "individual_training"
  | "collective_training"
  | "open_training"
  | "competition"
  | "friendly_competition";

export default function NewActivityPage() {
  const router = useRouter();

  const [title, setTitle] = useState("");
  const [type, setType] = useState<ActivityType>("collective_training");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [scoringEnabled, setScoringEnabled] = useState(true);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const activityId = crypto.randomUUID();

    const activity = {
      id: activityId,
      title,
      type,
      description,
      location,
      startsAt,
      endsAt: endsAt || undefined,
      scoringEnabled,
      status: "planned",
      createdAt: new Date().toISOString(),
    };

    const existingActivities = JSON.parse(
      localStorage.getItem("archery-manager-activities") || "[]"
    );

    localStorage.setItem(
      "archery-manager-activities",
      JSON.stringify([...existingActivities, activity])
    );

    router.push(`/activites/${activityId}`);
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/activites"
          className="text-sm text-slate-500 hover:text-slate-900"
        >
          ← Retour aux activités
        </Link>

        <h1 className="mt-4 text-3xl font-bold">
          Nouvelle activité
        </h1>

        <p className="mt-2 text-slate-500">
          Renseignez les informations générales de l'activité.
        </p>

        <form
          onSubmit={handleSubmit}
          className="mt-8 space-y-6 rounded-xl bg-white p-6 shadow-sm"
        >
          <div>
            <label className="mb-2 block text-sm font-medium">
              Nom de l'activité *
            </label>
            <input
              type="text"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              className="w-full rounded-lg border border-slate-300 p-3"
              placeholder="Ex. Entraînement du samedi matin"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Type d'activité *
            </label>
            <select
              value={type}
              onChange={(event) =>
                setType(event.target.value as ActivityType)
              }
              className="w-full rounded-lg border border-slate-300 p-3"
            >
              <option value="individual_training">
                Entraînement individuel
              </option>
              <option value="collective_training">
                Entraînement collectif
              </option>
              <option value="open_training">
                Entraînement ouvert
              </option>
              <option value="competition">
                Compétition officielle
              </option>
              <option value="friendly_competition">
                Compétition amicale
              </option>
            </select>
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Description
            </label>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              className="w-full rounded-lg border border-slate-300 p-3"
              placeholder="Informations complémentaires..."
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium">
              Lieu
            </label>
            <input
              type="text"
              value={location}
              onChange={(event) => setLocation(event.target.value)}
              className="w-full rounded-lg border border-slate-300 p-3"
              placeholder="Lieu de l'activité"
            />
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label className="mb-2 block text-sm font-medium">
                Date et heure de début *
              </label>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium">
                Date et heure de fin
              </label>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
                min={startsAt || undefined}
                className="w-full rounded-lg border border-slate-300 p-3"
              />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 p-4">
            <label className="flex items-center gap-3">
              <input
                type="checkbox"
                checked={scoringEnabled}
                onChange={(event) =>
                  setScoringEnabled(event.target.checked)
                }
                className="h-4 w-4"
              />
              <span className="text-sm font-medium">
                Activer la saisie des scores
              </span>
            </label>
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-5">
            <Link
              href="/activites"
              className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-medium hover:bg-slate-50"
            >
              Annuler
            </Link>

            <button
              type="submit"
              className="rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400"
            >
              Créer l'activité
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
