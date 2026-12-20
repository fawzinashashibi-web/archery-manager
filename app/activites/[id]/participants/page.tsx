"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityParticipant, ActivityParticipantStatus } from "@/lib/models";
import {
  addArcherToActivity,
  addVisitorToActivity,
  getActivity,
  getActivityParticipants,
  getParticipantIdentity,
  listAvailableArchers,
  updateActivityParticipantStatus,
  type AvailableArcher,
} from "@/lib/data/activity-service";

const statusLabels: Record<ActivityParticipantStatus, string> = {
  registered: "En attente",
  present: "Présent",
  withdrawn: "Retiré",
  completed: "Participation terminée",
};

const statusClasses: Record<ActivityParticipantStatus, string> = {
  registered: "bg-blue-100 text-blue-800",
  present: "bg-green-100 text-green-800",
  withdrawn: "bg-red-100 text-red-800",
  completed: "bg-slate-200 text-slate-700",
};

function ActivityParticipantsContent() {
  const params = useParams<{ id: string }>();
  const activityId = params.id;
  const [activity, setActivity] = useState<Activity | null>(null);
  const [archers, setArchers] = useState<AvailableArcher[]>([]);
  const [participants, setParticipants] = useState<ActivityParticipant[]>([]);
  const [search, setSearch] = useState("");
  const [showVisitorForm, setShowVisitorForm] = useState(false);
  const [visitorFirstName, setVisitorFirstName] = useState("");
  const [visitorLastName, setVisitorLastName] = useState("");
  const [visitorBirthDate, setVisitorBirthDate] = useState("");
  const [visitorEmail, setVisitorEmail] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function reload() {
    const [foundActivity, foundParticipants, foundArchers] = await Promise.all([
      getActivity(activityId),
      getActivityParticipants(activityId),
      listAvailableArchers(),
    ]);
    setActivity(foundActivity ?? null);
    setParticipants(foundParticipants);
    setArchers(foundArchers);
  }

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [foundActivity, foundParticipants, foundArchers] = await Promise.all([
          getActivity(activityId),
          getActivityParticipants(activityId),
          listAvailableArchers(),
        ]);
        if (!active) return;
        setActivity(foundActivity ?? null);
        setParticipants(foundParticipants);
        setArchers(foundArchers);
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger les participants.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [activityId]);

  const activeParticipants = useMemo(
    () => participants.filter((participant) => participant.status !== "withdrawn"),
    [participants],
  );
  const activeProfileIds = useMemo(
    () => new Set(activeParticipants.map((participant) => participant.archerProfileId).filter((id): id is string => Boolean(id))),
    [activeParticipants],
  );
  const availableArchers = useMemo(() => {
    const query = search.trim().toLocaleLowerCase("fr");
    return archers.filter((archer) => {
      if (activeProfileIds.has(archer.id)) return false;
      if (!query) return true;
      return `${archer.firstName} ${archer.lastName}`.toLocaleLowerCase("fr").includes(query)
        || (archer.email ?? "").toLocaleLowerCase("fr").includes(query);
    });
  }, [archers, activeProfileIds, search]);

  const isCollectiveTraining = activity?.type === "collective_training";
  const canEditParticipants = isCollectiveTraining && activity?.status !== "completed" && activity?.status !== "cancelled";
  const isTraining = activity?.type === "individual_training" || activity?.type === "collective_training";

  async function handleAddArcher(archer: AvailableArcher) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await addArcherToActivity(activityId, archer.id);
      await reload();
      setSearch("");
      setMessage(`${archer.firstName} ${archer.lastName} a été ajouté à l'entraînement.`);
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Impossible d'ajouter cet archer.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddVisitor(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await addVisitorToActivity(activityId, {
        firstName: visitorFirstName,
        lastName: visitorLastName,
        birthDate: visitorBirthDate || undefined,
        email: visitorEmail || undefined,
        phone: visitorPhone || undefined,
      });
      await reload();
      setVisitorFirstName("");
      setVisitorLastName("");
      setVisitorBirthDate("");
      setVisitorEmail("");
      setVisitorPhone("");
      setShowVisitorForm(false);
      setMessage("Le visiteur a été ajouté à cette séance. Aucune fiche permanente n'a été créée.");
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Impossible d'ajouter ce visiteur.");
    } finally {
      setSaving(false);
    }
  }

  async function handleStatusChange(participant: ActivityParticipant, status: ActivityParticipantStatus) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await updateActivityParticipantStatus(activityId, participant.id, status);
      await reload();
      setMessage("Le statut du participant a été enregistré.");
    } catch (updateError) {
      setError(updateError instanceof Error ? updateError.message : "Impossible de modifier le statut.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <main className="mx-auto max-w-5xl p-6"><p className="text-sm text-slate-500">Chargement des participants…</p></main>;
  }

  if (!activity) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 text-slate-900">
        <div className="mx-auto max-w-5xl">
          <Link href="/activites" className="text-sm text-slate-500 hover:text-slate-900">← Retour aux entraînements</Link>
          <div className="mt-8 rounded-xl bg-white p-6 shadow-sm"><h1 className="text-xl font-bold">Entraînement introuvable</h1><p className="mt-2 text-slate-500">Cette séance n&apos;existe pas ou n&apos;est plus disponible sur cet appareil.</p></div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-5xl">
        <Link href={`/activites/${activityId}`} className="text-sm text-slate-500 hover:text-slate-900">← Retour à l&apos;entraînement</Link>
        <div className="mt-5">
          <h1 className="text-3xl font-bold">Participants</h1>
          <p className="mt-2 text-slate-500">{activity.title}</p>
          <p className="mt-1 text-xs text-slate-500">{activity.type === "individual_training" ? "Séance individuelle" : activity.type === "collective_training" ? "Séance collective" : "Activité historique"}</p>
        </div>

        {error && <div role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {message && <div role="status" className="mt-5 rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</div>}

        {!isTraining && <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Cette activité n&apos;est pas un entraînement V1. Ses anciens participants sont conservés en lecture seule ; la gestion des compétitions sera reprise en V2.</div>}

        {activity.type === "individual_training" && (
          <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">Un entraînement individuel est associé à un seul archer, choisi lors de sa création. La fiche de cet archer reste indépendante de la séance.</div>
        )}

        <section className="mt-7 rounded-xl bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">Participants de la séance</h2>
              <p className="mt-1 text-sm text-slate-500">{activeParticipants.length} participant(s) actif(s) · {participants.length - activeParticipants.length} retrait(s)</p>
            </div>
            <button type="button" onClick={() => void reload()} disabled={saving} className="text-sm font-medium text-amber-800 underline">Actualiser</button>
          </div>

          {participants.length === 0 ? (
            <p className="mt-5 rounded-lg bg-slate-50 p-5 text-sm text-slate-500">Aucun participant n&apos;est encore associé à cette séance.</p>
          ) : (
            <div className="mt-5 divide-y divide-slate-200">
              {participants.map((participant) => {
                const identity = getParticipantIdentity(participant, archers);
                const isVisitor = !participant.archerProfileId;
                const linkedArcher = participant.archerProfileId ? archers.find((item) => item.id === participant.archerProfileId) : undefined;
                return (
                  <div key={participant.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="font-semibold">{identity ? `${identity.firstName} ${identity.lastName}` : "Identité non disponible"}</p>
                      <p className="mt-1 text-xs text-slate-500">{isVisitor ? "Visiteur — identité limitée à cette séance" : linkedArcher?.recordStatus === "provisional" ? "Archer enregistré — fiche provisoire" : "Archer enregistré"}</p>
                      {identity?.email && <p className="mt-1 text-xs text-slate-500">{identity.email}</p>}
                      {participant.arrivedAt && participant.status === "present" && <p className="mt-1 text-xs text-green-700">Présent depuis le {new Date(participant.arrivedAt).toLocaleString("fr-FR")}</p>}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusClasses[participant.status]}`}>{statusLabels[participant.status]}</span>
                      {isTraining && (
                        <select aria-label={`Statut de ${identity?.firstName ?? "ce participant"}`} value={participant.status} disabled={saving || activity.status === "completed" || activity.status === "cancelled"} onChange={(event) => void handleStatusChange(participant, event.target.value as ActivityParticipantStatus)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                          <option value="registered">À venir</option><option value="present">Présent</option><option value="withdrawn">Retirer de la séance</option><option value="completed">Participation terminée</option>
                        </select>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {canEditParticipants && (
          <div className="mt-7 grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold">Ajouter un archer enregistré</h2>
              <p className="mt-1 text-sm text-slate-500">Choisissez un archer présent dans l&apos;annuaire. Sa fiche personnelle ne sera pas modifiée.</p>
              <label htmlFor="archer-search" className="sr-only">Rechercher un archer</label>
              <input id="archer-search" value={search} onChange={(event) => setSearch(event.target.value)} className="mt-4 w-full rounded-lg border border-slate-300 p-3" placeholder="Rechercher par nom ou adresse e-mail…" />
              {availableArchers.length > 0 ? (
                <div className="mt-3 max-h-80 divide-y divide-slate-100 overflow-y-auto">
                  {availableArchers.map((archer) => (
                    <div key={archer.id} className="flex items-center justify-between gap-3 py-3">
                      <div><p className="font-medium">{archer.firstName} {archer.lastName}</p>{archer.recordStatus === "provisional" && <p className="mt-1 text-xs text-amber-700">Fiche provisoire</p>}</div>
                      <button type="button" disabled={saving} onClick={() => void handleAddArcher(archer)} className="rounded-lg bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">Ajouter</button>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-4 text-sm text-slate-500">Aucun archer disponible ne correspond à cette recherche.</p>}
            </section>

            <section className="rounded-xl bg-white p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div><h2 className="text-lg font-semibold">Ajouter un visiteur</h2><p className="mt-1 text-sm text-slate-500">Aucune fiche permanente, affiliation ou licence n&apos;est créée.</p></div>
                <button type="button" onClick={() => setShowVisitorForm((current) => !current)} className="text-sm font-medium text-amber-800 underline">{showVisitorForm ? "Fermer" : "+ Nouveau visiteur"}</button>
              </div>
              {showVisitorForm && (
                <form onSubmit={handleAddVisitor} className="mt-5 space-y-4">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div><label htmlFor="visitor-first" className="mb-1 block text-sm font-medium">Prénom *</label><input id="visitor-first" value={visitorFirstName} onChange={(event) => setVisitorFirstName(event.target.value)} required className="w-full rounded-lg border border-slate-300 p-3" /></div>
                    <div><label htmlFor="visitor-last" className="mb-1 block text-sm font-medium">Nom *</label><input id="visitor-last" value={visitorLastName} onChange={(event) => setVisitorLastName(event.target.value)} required className="w-full rounded-lg border border-slate-300 p-3" /></div>
                    <div><label htmlFor="visitor-birth" className="mb-1 block text-sm font-medium">Date de naissance</label><input id="visitor-birth" type="date" value={visitorBirthDate} onChange={(event) => setVisitorBirthDate(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3" /></div>
                    <div><label htmlFor="visitor-email" className="mb-1 block text-sm font-medium">E-mail</label><input id="visitor-email" type="email" value={visitorEmail} onChange={(event) => setVisitorEmail(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3" /></div>
                    <div className="sm:col-span-2"><label htmlFor="visitor-phone" className="mb-1 block text-sm font-medium">Téléphone</label><input id="visitor-phone" type="tel" value={visitorPhone} onChange={(event) => setVisitorPhone(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3" /></div>
                  </div>
                  <div className="flex justify-end"><button type="submit" disabled={saving} className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">{saving ? "Enregistrement…" : "Ajouter le visiteur"}</button></div>
                </form>
              )}
            </section>
          </div>
        )}
      </div>
    </main>
  );
}

export default function ActivityParticipantsPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl p-6"><p className="text-sm text-slate-600">Chargement des participants…</p></main>}>
      <ActivityParticipantsContent />
    </Suspense>
  );
}
