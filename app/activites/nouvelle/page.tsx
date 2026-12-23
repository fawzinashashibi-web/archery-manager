"use client";

import { useEffect, useMemo, useState } from "react";
import type { Organization } from "@/lib/models";
import { listOrganizations } from "@/lib/data/organization-service";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  createTrainingActivity,
  type TrainingActivityType,
} from "@/lib/data/activity-service";
import {
  ARCHER_DIRECTORY_CHANGED_EVENT,
  listActiveArchers,
  type AvailableArcher,
} from "@/lib/data/archer-directory-service";

function toLocalDateTimeValue(date: Date): string {
  const offset = date.getTimezoneOffset();
  const local = new Date(date.getTime() - offset * 60_000);
  return local.toISOString().slice(0, 16);
}

export default function NewActivityPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<TrainingActivityType>("collective_training");
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [organizationId, setOrganizationId] = useState("");
  const [loadingOrganizations, setLoadingOrganizations] = useState(true);
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [scoringEnabled, setScoringEnabled] = useState(true);
  const [archers, setArchers] = useState<AvailableArcher[]>([]);
  const [individualArcherId, setIndividualArcherId] = useState("");
  const [loadingArchers, setLoadingArchers] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // L'heure courante est initialisée après l'hydratation : une Date calculée
  // pendant le pré-rendu serveur ne doit pas être embarquée dans le HTML statique.
  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setStartsAt((current) => current || toLocalDateTimeValue(new Date()));
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    let active = true;
    void listOrganizations().then((items) => {
      if (active) setOrganizations(items.filter((item) => item.isActive));
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger les organisations.");
    }).finally(() => {
      if (active) setLoadingOrganizations(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (type !== "individual_training") return;
    let active = true;

    async function refreshArchers() {
      if (active) setLoadingArchers(true);
      try {
        const result = await listActiveArchers();
        if (!active) return;
        setArchers(result);
        setIndividualArcherId((current) =>
          result.some((item) => item.id === current) ? current : result[0]?.id || "",
        );
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger les archers.");
      } finally {
        if (active) setLoadingArchers(false);
      }
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === "archers" || event.key === null) void refreshArchers();
    };
    void refreshArchers();
    window.addEventListener(ARCHER_DIRECTORY_CHANGED_EVENT, refreshArchers);
    window.addEventListener("storage", handleStorage);
    return () => {
      active = false;
      window.removeEventListener(ARCHER_DIRECTORY_CHANGED_EVENT, refreshArchers);
      window.removeEventListener("storage", handleStorage);
    };
  }, [type]);

  const selectedArcher = useMemo(
    () => archers.find((archer) => archer.id === individualArcherId) ?? null,
    [archers, individualArcherId],
  );

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const activity = await createTrainingActivity({
        title,
        type,
        organizationId: organizationId || undefined,
        description,
        location,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
        scoringEnabled,
        individualArcherId: type === "individual_training" ? individualArcherId : undefined,
      });
      router.push(`/activites/${activity.id}`);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "L'entraînement n'a pas pu être créé.");
      setSubmitting(false);
    }
  }

  const individualNeedsArcher = type === "individual_training";
  const canSubmit = !submitting && !loadingOrganizations && (!individualNeedsArcher || Boolean(selectedArcher)) && !loadingArchers;

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-3xl">
        <Link href="/activites" className="text-sm text-slate-500 hover:text-slate-900">
          ← Retour aux entraînements
        </Link>

        <h1 className="mt-4 text-3xl font-bold">Nouvel entraînement</h1>
        <p className="mt-2 text-slate-500">
          Créez une séance individuelle ou collective. Les données seront enregistrées sur cet appareil.
        </p>

        <form onSubmit={handleSubmit} className="mt-8 space-y-6 rounded-xl bg-white p-6 shadow-sm">
          {error && <div role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</div>}

          <div>
            <label htmlFor="activity-title" className="mb-2 block text-sm font-medium">Nom de l&apos;entraînement *</label>
            <input id="activity-title" type="text" value={title} onChange={(event) => setTitle(event.target.value)} required maxLength={120} className="w-full rounded-lg border border-slate-300 p-3" placeholder="Ex. Entraînement du samedi matin" />
          </div>

          <div>
            <label htmlFor="activity-organization" className="mb-2 block text-sm font-medium">Organisation organisatrice (facultatif)</label>
            <select id="activity-organization" value={organizationId} onChange={(event) => setOrganizationId(event.target.value)} disabled={loadingOrganizations} className="w-full rounded-lg border border-slate-300 bg-white p-3 disabled:opacity-50">
              <option value="">{loadingOrganizations ? "Chargement des organisations…" : "Aucune organisation (ex. archer indépendant)"}</option>
              {organizations.map((organization) => <option key={organization.id} value={organization.id}>{organization.name}{organization.city ? ` — ${organization.city}` : ""}</option>)}
            </select>
            <p className="mt-1 text-xs text-slate-500">Le logo de cette organisation pourra figurer sur les feuilles de marque. Pour un entraînement individuel indépendant, laissez ce champ vide.</p>
          </div>

          <div>
            <label htmlFor="activity-type" className="mb-2 block text-sm font-medium">Type d&apos;entraînement *</label>
            <select id="activity-type" value={type} onChange={(event) => setType(event.target.value as TrainingActivityType)} className="w-full rounded-lg border border-slate-300 bg-white p-3">
              <option value="collective_training">Entraînement collectif</option>
              <option value="individual_training">Entraînement individuel</option>
            </select>
          </div>

          {individualNeedsArcher && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-4">
              <label htmlFor="individual-archer" className="mb-2 block text-sm font-medium">Archer concerné *</label>
              {loadingArchers ? (
                <p className="text-sm text-slate-600">Chargement de l&apos;annuaire…</p>
              ) : archers.length > 0 ? (
                <>
                  <select id="individual-archer" value={individualArcherId} onChange={(event) => setIndividualArcherId(event.target.value)} required className="w-full rounded-lg border border-slate-300 bg-white p-3">
                    {archers.map((archer) => (
                      <option key={archer.id} value={archer.id}>{archer.firstName} {archer.lastName}{archer.recordStatus === "provisional" ? " — fiche provisoire" : ""}</option>
                    ))}
                  </select>
                  <p className="mt-2 text-xs text-slate-600">Les archers indépendants sont également disponibles. La fiche de l&apos;archer ne sera pas modifiée.</p>
                </>
              ) : (
                <div className="text-sm text-slate-700">
                  Aucun archer actif n&apos;est disponible. Créez d&apos;abord une fiche dans l&apos;annuaire des archers.
                  <div className="mt-2"><Link href="/archers/nouveau" className="font-medium text-amber-800 underline">Créer une fiche d&apos;archer</Link></div>
                </div>
              )}
            </div>
          )}

          <div>
            <label htmlFor="activity-description" className="mb-2 block text-sm font-medium">Description</label>
            <textarea id="activity-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="w-full rounded-lg border border-slate-300 p-3" placeholder="Informations complémentaires…" />
          </div>

          <div>
            <label htmlFor="activity-location" className="mb-2 block text-sm font-medium">Lieu</label>
            <input id="activity-location" type="text" value={location} onChange={(event) => setLocation(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3" placeholder="Lieu de l'entraînement" />
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div>
              <label htmlFor="activity-start" className="mb-2 block text-sm font-medium">Date et heure de début *</label>
              <input id="activity-start" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required className="w-full rounded-lg border border-slate-300 p-3" />
            </div>
            <div>
              <label htmlFor="activity-end" className="mb-2 block text-sm font-medium">Date et heure de fin</label>
              <input id="activity-end" type="datetime-local" value={endsAt} onChange={(event) => setEndsAt(event.target.value)} min={startsAt || undefined} className="w-full rounded-lg border border-slate-300 p-3" />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 p-4">
            <label className="flex items-center gap-3">
              <input type="checkbox" checked={scoringEnabled} onChange={(event) => setScoringEnabled(event.target.checked)} className="h-4 w-4" />
              <span className="text-sm font-medium">Activer la saisie des scores</span>
            </label>
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-5">
            <Link href="/activites" className="rounded-lg border border-slate-300 px-5 py-3 text-sm font-medium hover:bg-slate-50">Annuler</Link>
            <button type="submit" disabled={!canSubmit} className="rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? "Enregistrement…" : "Créer l'entraînement"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
