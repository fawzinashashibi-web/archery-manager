"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityParticipant, ActivityParticipantStatus } from "@/lib/models";
import {
  addArcherToActivity,
  addVisitorToActivity,
  deleteVisitorParticipationData,
  getCompetitionRegistrationOptions,
  updateCompetitionParticipantRegistration,
  type CompetitionRegistrationOption,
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
  const [registrationOptions, setRegistrationOptions] = useState<Record<string, CompetitionRegistrationOption[]>>({});
  const [registrationDrafts, setRegistrationDrafts] = useState<Record<string, { organizationId: string; licenseNumber: string }>>({});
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

  async function loadCompetitionRegistrationChoices(foundActivity: Activity | undefined, foundParticipants: ActivityParticipant[]) {
    if (!foundActivity || (foundActivity.type !== "competition" && foundActivity.type !== "friendly_competition")) {
      setRegistrationOptions({});
      setRegistrationDrafts({});
      return;
    }
    const rows = await Promise.all(foundParticipants.map(async (participant) => [
      participant.id,
      participant.archerProfileId ? await getCompetitionRegistrationOptions(foundActivity.id, participant.id) : [],
    ] as const));
    setRegistrationOptions(Object.fromEntries(rows));
    setRegistrationDrafts(Object.fromEntries(foundParticipants.map((participant) => [
      participant.id,
      {
        organizationId: participant.competitionRegistrationSnapshot?.organizationId ?? "",
        licenseNumber: participant.competitionRegistrationSnapshot?.licenseNumber ?? "",
      },
    ])));
  }

  async function reload() {
    const [foundActivity, foundParticipants, foundArchers] = await Promise.all([
      getActivity(activityId),
      getActivityParticipants(activityId),
      listAvailableArchers(),
    ]);
    setActivity(foundActivity ?? null);
    setParticipants(foundParticipants);
    setArchers(foundArchers);
    await loadCompetitionRegistrationChoices(foundActivity, foundParticipants);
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
        await loadCompetitionRegistrationChoices(foundActivity, foundParticipants);
        if (!active) return;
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
  const isCompetition = activity?.type === "competition" || activity?.type === "friendly_competition";
  const canEditCompetitionRegistration = Boolean(isCompetition && activity && !["in_progress", "completed", "cancelled"].includes(activity.status) && Number.isFinite(new Date(activity.startsAt).getTime()) && Date.now() < new Date(activity.startsAt).getTime());
  const canEditParticipants = (isCollectiveTraining && activity?.status !== "completed" && activity?.status !== "cancelled")
    || (isCompetition && canEditCompetitionRegistration);
  const isTraining = activity?.type === "individual_training" || activity?.type === "collective_training";

  async function handleAddArcher(archer: AvailableArcher) {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await addArcherToActivity(activityId, archer.id);
      await reload();
      setSearch("");
      setMessage(isCompetition
        ? `${archer.firstName} ${archer.lastName} a été inscrit à la compétition. Déclarez maintenant le club et la licence utilisés pour cette inscription.`
        : `${archer.firstName} ${archer.lastName} a été ajouté à l'entraînement.`);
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

  async function handleSaveCompetitionRegistration(participant: ActivityParticipant) {
    const draft = registrationDrafts[participant.id];
    if (!draft?.organizationId || !draft.licenseNumber) {
      setError("Sélectionnez le club et le numéro de licence déclarés par l'archer.");
      return;
    }
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await updateCompetitionParticipantRegistration(activityId, participant.id, {
        organizationId: draft.organizationId,
        licenseNumber: draft.licenseNumber,
      });
      await reload();
      setMessage("Les informations d'inscription ont été enregistrées. Les feuilles déjà générées ont été actualisées avant le début de la compétition.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Impossible d'enregistrer l'inscription.");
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

  async function handleDeleteVisitor(participant: ActivityParticipant) {
    const identity = getParticipantIdentity(participant, archers);
    const displayName = identity ? identity.firstName + " " + identity.lastName : "ce visiteur";
    if (!window.confirm(
      "Supprimer les données temporaires de " + displayName + " ? Vérifiez d'abord que sa feuille de marque lui a été transmise s'il l'a demandée. Cette action supprime définitivement sa participation, sa feuille et ses tirs.",
    )) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await deleteVisitorParticipationData(activityId, participant.id);
      await reload();
      setMessage("Les données temporaires de " + displayName + " ont été supprimées.");
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : "Impossible de supprimer les données du visiteur.");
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
        <Link href={`/activites/${activityId}`} className="text-sm text-slate-500 hover:text-slate-900">← Retour à l&apos;activité</Link>
        <div className="mt-5">
          <h1 className="text-3xl font-bold">Participants</h1>
          <p className="mt-2 text-slate-500">{activity.title}</p>
          <p className="mt-1 text-xs text-slate-500">{activity.type === "individual_training" ? "Séance individuelle" : activity.type === "collective_training" ? "Séance collective" : activity.type === "competition" ? "Compétition officielle" : activity.type === "friendly_competition" ? "Compétition amicale" : "Activité historique"}</p>
        </div>

        {error && <div role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {message && <div role="status" className="mt-5 rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</div>}

        {isCompetition && <div className="mt-6 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">Pour chaque compétiteur, vérifiez le club et le numéro de licence déclarés à l&apos;inscription. Toute correction doit passer par l&apos;organisateur et n&apos;est possible qu&apos;avant le début de la compétition.</div>}
        {!isTraining && !isCompetition && <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Cette activité historique est conservée en lecture seule.</div>}

        {activity.type === "individual_training" && (
          <div className="mt-6 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">Un entraînement individuel est associé à un seul archer, choisi lors de sa création. La fiche de cet archer reste indépendante de la séance.</div>
        )}

        <section className="mt-7 rounded-xl bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-semibold">{isCompetition ? "Compétiteurs inscrits" : "Participants de la séance"}</h2>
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
                      {isCompetition && participant.archerProfileId && (
                        <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
                          <p className="text-xs font-semibold text-slate-700">Club et licence déclarés à l&apos;inscription</p>
                          {participant.competitionRegistrationSnapshot && <p className="mt-1 text-sm">{participant.competitionRegistrationSnapshot.organizationName} · Licence {participant.competitionRegistrationSnapshot.licenseNumber}</p>}
                          {canEditCompetitionRegistration && participant.status !== "withdrawn" ? (
                            <div className="mt-2 flex flex-wrap gap-2">
                              <select aria-label={`Club d'inscription de ${identity?.firstName ?? "l'archer"}`} value={registrationDrafts[participant.id]?.organizationId ?? ""} onChange={(event) => setRegistrationDrafts((current) => ({ ...current, [participant.id]: { organizationId: event.target.value, licenseNumber: "" } }))} className="min-w-48 rounded border border-slate-300 bg-white px-2 py-2 text-sm">
                                <option value="">Choisir le club</option>
                                {(registrationOptions[participant.id] ?? []).map((option) => <option key={option.organizationId} value={option.organizationId}>{option.organizationName}</option>)}
                              </select>
                              <select aria-label={`Licence de ${identity?.firstName ?? "l'archer"}`} value={registrationDrafts[participant.id]?.licenseNumber ?? ""} onChange={(event) => setRegistrationDrafts((current) => ({ ...current, [participant.id]: { organizationId: current[participant.id]?.organizationId ?? "", licenseNumber: event.target.value } }))} disabled={!registrationDrafts[participant.id]?.organizationId} className="min-w-40 rounded border border-slate-300 bg-white px-2 py-2 text-sm">
                                <option value="">Choisir la licence</option>
                                {(registrationOptions[participant.id] ?? []).find((option) => option.organizationId === registrationDrafts[participant.id]?.organizationId)?.licenseNumbers.map((number) => <option key={number} value={number}>{number}</option>)}
                              </select>
                              <button type="button" disabled={saving || !registrationDrafts[participant.id]?.organizationId || !registrationDrafts[participant.id]?.licenseNumber} onClick={() => void handleSaveCompetitionRegistration(participant)} className="rounded bg-blue-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Enregistrer / corriger</button>
                            </div>
                          ) : <p className="mt-2 text-xs text-slate-500">Inscription verrouillée : la compétition a commencé ou sa date de début est atteinte.</p>}
                          {!registrationOptions[participant.id]?.length && <p className="mt-2 text-xs text-amber-800">Aucun couple club/licence actif n&apos;a été trouvé dans le profil de cet archer.</p>}
                        </div>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-3 py-1 text-xs font-medium ${statusClasses[participant.status]}`}>{statusLabels[participant.status]}</span>
                      {isTraining && (
                        <select aria-label={`Statut de ${identity?.firstName ?? "ce participant"}`} value={participant.status} disabled={saving || activity.status === "completed" || activity.status === "cancelled"} onChange={(event) => void handleStatusChange(participant, event.target.value as ActivityParticipantStatus)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                          <option value="registered">À venir</option><option value="present">Présent</option><option value="withdrawn">Retirer de la séance</option><option value="completed">Participation terminée</option>
                        </select>
                      )}
                      {isVisitor && isCollectiveTraining && activity.status === "completed" && (
                        <>
                          <Link href={`/activites/${activityId}/feuilles-de-marque`} className="text-sm font-medium text-blue-700 underline">Consulter les feuilles avant transmission</Link>
                          <button type="button" disabled={saving} onClick={() => void handleDeleteVisitor(participant)} className="rounded-lg border border-red-300 px-3 py-2 text-sm font-semibold text-red-700 disabled:opacity-50">Supprimer les données du visiteur</button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {canEditParticipants && (
          <div className={isCompetition ? "mt-7" : "mt-7 grid gap-6 lg:grid-cols-2"}>
            <section className="rounded-xl bg-white p-6 shadow-sm">
              <h2 className="text-lg font-semibold">{isCompetition ? "Inscrire un compétiteur" : "Ajouter un archer enregistré"}</h2>
              <p className="mt-1 text-sm text-slate-500">{isCompetition ? "Sélectionnez un archer de l'annuaire. Après son ajout, choisissez le club et le numéro de licence qu'il déclare pour cette compétition." : "Choisissez un archer présent dans l'annuaire. Sa fiche personnelle ne sera pas modifiée."}</p>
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

            {isCollectiveTraining && <section className="rounded-xl bg-white p-6 shadow-sm">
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
            </section>}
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
