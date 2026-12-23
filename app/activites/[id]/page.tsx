"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityStatus, Organization, ScoreSheet } from "@/lib/models";
import { completeTrainingActivity, getActivity, getActivityParticipants, updateTrainingActivity } from "@/lib/data/activity-service";
import { getActivityCourseData } from "@/lib/data/course-service";
import { listScoreSheetsForCourse, selectCanonicalTrainingScoreSheets } from "@/lib/data/score-sheet-service";
import { listOrganizations } from "@/lib/data/organization-service";

const activityTypeLabels: Record<string, string> = {
  individual_training: "Entraînement individuel",
  collective_training: "Entraînement collectif",
  open_training: "Entraînement ouvert (historique)",
  competition: "Compétition officielle",
  friendly_competition: "Compétition amicale",
};

const statusLabels: Record<ActivityStatus, string> = {
  planned: "Prévu",
  open: "Ouvert",
  in_progress: "En cours",
  completed: "Terminé",
  cancelled: "Annulé",
};

function localDateTime(value?: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function ActivityDetailContent() {
  const params = useParams<{ id: string }>();
  const activityId = params.id;
  const [activity, setActivity] = useState<Activity | null>(null);
  const [participantCount, setParticipantCount] = useState(0);
  const [activeParticipantIds, setActiveParticipantIds] = useState<string[]>([]);
  const [presentCount, setPresentCount] = useState(0);
  const [courseCount, setCourseCount] = useState(0);
  const [unvalidatedOpenCourseCount, setUnvalidatedOpenCourseCount] = useState(0);
  const [unvalidatedOpenSheetCount, setUnvalidatedOpenSheetCount] = useState(0);
  const [scoreSheets, setScoreSheets] = useState<ScoreSheet[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [endsAt, setEndsAt] = useState("");
  const [status, setStatus] = useState<ActivityStatus>("planned");
  const [scoringEnabled, setScoringEnabled] = useState(true);
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selectedOrganizationId, setSelectedOrganizationId] = useState("");
  const [loadingOrganizations, setLoadingOrganizations] = useState(true);

  useEffect(() => {
    let active = true;
    void listOrganizations().then((items) => {
      if (active) setOrganizations(items);
    }).catch((loadError: unknown) => {
      if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger les organisations.");
    }).finally(() => {
      if (active) setLoadingOrganizations(false);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [foundActivity, participants, courseData] = await Promise.all([
          getActivity(activityId),
          getActivityParticipants(activityId),
          getActivityCourseData(activityId),
        ]);
        if (!active) return;
        if (!foundActivity) {
          setActivity(null);
          return;
        }
        setActivity(foundActivity);
        const activeParticipants = participants.filter((item) => item.status !== "withdrawn");
        setParticipantCount(activeParticipants.length);
        setActiveParticipantIds(activeParticipants.map((item) => item.id));
        setPresentCount(participants.filter((item) => item.status === "present").length);
        setCourseCount(courseData.courses.length);
        setUnvalidatedOpenCourseCount(foundActivity.type === "collective_training"
          ? courseData.courses.filter((course) => course.targetMode === "open" && (!course.validatedTargetCount || !course.targetCountValidatedAt)).length
          : 0);
        const sheetsByCourse = await Promise.all(courseData.courses.map((course) => listScoreSheetsForCourse(activityId, course.id)));
        if (!active) return;
        setUnvalidatedOpenSheetCount(foundActivity.type === "individual_training" && foundActivity.scoringEnabled !== false
          ? courseData.courses.reduce((total, course, index) => {
            if (course.targetMode !== "open") return total;
            const courseSheets = selectCanonicalTrainingScoreSheets(
              sheetsByCourse[index] ?? [],
              activeParticipants.map((participant) => participant.id),
            ).sheets;
            return total + activeParticipants.filter((participant) => !courseSheets.some((sheet) =>
              sheet.activityParticipantId === participant.id && Boolean(sheet.validatedTargetCount),
            )).length;
          }, 0)
          : 0);
        setScoreSheets(sheetsByCourse.flat());
        setTitle(foundActivity.title);
        setDescription(foundActivity.description ?? "");
        setLocation(foundActivity.location ?? "");
        setStartsAt(localDateTime(foundActivity.startsAt));
        setEndsAt(localDateTime(foundActivity.endsAt));
        setStatus(foundActivity.status);
        setScoringEnabled(foundActivity.scoringEnabled !== false);
        setSelectedOrganizationId(foundActivity.organizationId ?? "");
      } catch (loadError) {
        if (active) setError(loadError instanceof Error ? loadError.message : "Impossible de charger cet entraînement.");
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [activityId]);

  const isTraining = activity?.type === "individual_training" || activity?.type === "collective_training" || activity?.type === "open_training";
  const canEditTraining = activity?.type === "individual_training" || activity?.type === "collective_training";
  const trainingSheetSelection = useMemo(
    () => selectCanonicalTrainingScoreSheets(scoreSheets, activeParticipantIds),
    [scoreSheets, activeParticipantIds],
  );
  const reportSheets = isTraining ? trainingSheetSelection.sheets : scoreSheets;
  const completedSheets = reportSheets.filter((sheet) => ["completed", "submitted", "verified", "validated", "corrected"].includes(sheet.status));
  const incompleteSheets = reportSheets.filter((sheet) => sheet.status === "incomplete");
  const inProgressSheets = reportSheets.filter((sheet) => sheet.status === "in_progress");
  const missingSheets = Math.max(0, participantCount * courseCount - trainingSheetSelection.sheets.length);
  const totalRecordedScore = reportSheets.reduce((total, sheet) => total + (sheet.scoreTotal ?? 0), 0);
  const totalRecordedSpots = reportSheets.reduce((total, sheet) => total + (sheet.spotCount ?? 0), 0);
  const totalRecordedTargets = reportSheets.reduce((total, sheet) => total + (sheet.targetsShot ?? 0), 0);
  const totalRecordedArrows = reportSheets.reduce((total, sheet) => total + (sheet.arrowsShot ?? 0), 0);
  const formattedStart = useMemo(() => {
    if (!activity) return "";
    const date = new Date(activity.startsAt);
    return Number.isNaN(date.getTime()) ? activity.startsAt : date.toLocaleString("fr-FR", { dateStyle: "full", timeStyle: "short" });
  }, [activity]);

  async function endTraining() {
    if (!activity || !isTraining || activity.status === "completed" || activity.status === "cancelled") return;
    if (!window.confirm("Terminer cet entraînement ? Les fiches de marque resteront consultables et modifiables après la clôture.")) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const completed = await completeTrainingActivity(activityId);
      setActivity(completed);
      setStatus(completed.status);
      setMessage("L’entraînement est terminé. Les fiches restent modifiables à tout moment.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Impossible de clôturer l’entraînement.");
    } finally {
      setSaving(false);
    }
  }

  async function saveActivity(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const updated = await updateTrainingActivity(activityId, {
        title,
        description,
        location,
        startsAt: new Date(startsAt).toISOString(),
        endsAt: endsAt ? new Date(endsAt).toISOString() : undefined,
        status,
        scoringEnabled,
        organizationId: selectedOrganizationId || null,
      });
      setActivity(updated);
      setEditing(false);
      setMessage("Les informations de l'entraînement ont été enregistrées.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Impossible d'enregistrer les modifications.");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <main className="mx-auto max-w-5xl p-6"><p className="text-sm text-slate-500">Chargement de l&apos;entraînement…</p></main>;
  }

  if (!activity) {
    return (
      <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
        <div className="mx-auto max-w-5xl">
          <Link href="/activites" className="text-sm text-slate-500 hover:text-slate-900">← Retour aux entraînements</Link>
          <div className="mt-8 rounded-xl bg-white p-6 shadow-sm">
            <h1 className="text-xl font-bold">Entraînement introuvable</h1>
            <p className="mt-2 text-slate-500">Cette séance n&apos;existe pas ou n&apos;est plus disponible sur cet appareil.</p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-100 p-6 text-slate-900 md:p-10">
      <div className="mx-auto max-w-5xl">
        <Link href="/activites" className="text-sm text-slate-500 hover:text-slate-900">← Retour aux entraînements</Link>

        <div className="mt-5 flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-amber-700">{activityTypeLabels[activity.type] ?? activity.type}</p>
            <h1 className="mt-1 text-3xl font-bold">{activity.title}</h1>
            <p className="mt-2 text-sm text-slate-500">{formattedStart}</p>
          </div>
          {isTraining && !editing && (
            <div className="flex flex-wrap gap-2">
              {activity.status !== "completed" && activity.status !== "cancelled" && <button type="button" onClick={() => void endTraining()} disabled={saving} className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">Terminer l&apos;entraînement</button>}
              {canEditTraining && <button type="button" onClick={() => setEditing(true)} className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium hover:bg-slate-50">Modifier l&apos;entraînement</button>}
            </div>
          )}
        </div>

        {isTraining && activity.type === "collective_training" && unvalidatedOpenCourseCount > 0 && <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><strong>Validation Open nécessaire.</strong> Le marqueur doit confirmer le nombre final commun de cibles pour {unvalidatedOpenCourseCount} parcours Open avant de clôturer l’entraînement. <Link href={`/activites/${activityId}/parcours`} className="ml-1 font-semibold underline">Valider les parcours</Link>.</div>}
        {isTraining && activity.type === "individual_training" && unvalidatedOpenSheetCount > 0 && <div className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><strong>Validation Open nécessaire.</strong> Le marqueur doit confirmer le nombre final de cibles sur {unvalidatedOpenSheetCount} feuille(s) individuelle(s) avant de clôturer l’entraînement. <Link href={`/activites/${activityId}/feuilles-de-marque`} className="ml-1 font-semibold underline">Ouvrir les feuilles de marque</Link>.</div>}
        {error && <div role="alert" className="mt-5 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {message && <div role="status" className="mt-5 rounded-lg bg-green-50 p-3 text-sm text-green-800">{message}</div>}

        {editing ? (
          <form onSubmit={saveActivity} className="mt-7 space-y-5 rounded-xl bg-white p-6 shadow-sm">
            <h2 className="text-xl font-semibold">Modifier les informations</h2>
            <div>
              <label htmlFor="detail-title" className="mb-1 block text-sm font-medium">Nom *</label>
              <input id="detail-title" value={title} onChange={(event) => setTitle(event.target.value)} required className="w-full rounded-lg border border-slate-300 p-3" />
            </div>
            <div>
              <label htmlFor="detail-description" className="mb-1 block text-sm font-medium">Description</label>
              <textarea id="detail-description" value={description} onChange={(event) => setDescription(event.target.value)} rows={3} className="w-full rounded-lg border border-slate-300 p-3" />
            </div>
            <div>
              <label htmlFor="detail-location" className="mb-1 block text-sm font-medium">Lieu</label>
              <input id="detail-location" value={location} onChange={(event) => setLocation(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3" />
            </div>
            <div>
              <label htmlFor="detail-organization" className="mb-1 block text-sm font-medium">Organisation organisatrice</label>
              <select id="detail-organization" value={selectedOrganizationId} onChange={(event) => setSelectedOrganizationId(event.target.value)} disabled={loadingOrganizations} className="w-full rounded-lg border border-slate-300 bg-white p-3 disabled:opacity-50">
                <option value="">{loadingOrganizations ? "Chargement des organisations…" : "Aucune organisation (ex. archer indépendant)"}</option>
                {organizations.map((organization) => <option key={organization.id} value={organization.id} disabled={!organization.isActive && organization.id !== selectedOrganizationId}>{organization.name}{organization.isActive ? "" : " — inactive"}</option>)}
              </select>
              <p className="mt-1 text-xs text-slate-500">Le logo de l&apos;organisation pourra figurer sur les feuilles de marque.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div><label htmlFor="detail-start" className="mb-1 block text-sm font-medium">Début *</label><input id="detail-start" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required className="w-full rounded-lg border border-slate-300 p-3" /></div>
              <div><label htmlFor="detail-end" className="mb-1 block text-sm font-medium">Fin</label><input id="detail-end" type="datetime-local" value={endsAt} min={startsAt || undefined} onChange={(event) => setEndsAt(event.target.value)} className="w-full rounded-lg border border-slate-300 p-3" /></div>
            </div>
            <div>
              <label htmlFor="detail-status" className="mb-1 block text-sm font-medium">État</label>
              <select id="detail-status" value={status} onChange={(event) => setStatus(event.target.value as ActivityStatus)} className="w-full rounded-lg border border-slate-300 bg-white p-3">
                <option value="planned">Prévu</option><option value="open">Ouvert</option><option value="in_progress">En cours</option><option value="completed">Terminé</option><option value="cancelled">Annulé</option>
              </select>
            </div>
            <label className="flex items-center gap-3 text-sm"><input type="checkbox" checked={scoringEnabled} onChange={(event) => setScoringEnabled(event.target.checked)} />Activer la saisie des scores</label>
            <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
              <button type="button" onClick={() => setEditing(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Annuler</button>
              <button type="submit" disabled={saving} className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-semibold text-slate-950 disabled:opacity-50">{saving ? "Enregistrement…" : "Enregistrer"}</button>
            </div>
          </form>
        ) : (
          <section className="mt-7 grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">État</p><p className="mt-2 text-lg font-semibold">{statusLabels[activity.status]}</p></div>
            <div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Participants actifs</p><p className="mt-2 text-3xl font-bold">{participantCount}</p></div>
            <div className="rounded-xl bg-white p-5 shadow-sm"><p className="text-sm text-slate-500">Présents</p><p className="mt-2 text-3xl font-bold">{presentCount}</p></div>
          </section>
        )}

        {!editing && isTraining && (
          <section className="mt-5 rounded-xl border border-blue-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Bilan des feuilles de marque</h2>
            <p className="mt-1 text-sm text-slate-600">État des saisies pour l’ensemble des parcours. La clôture de l’entraînement n’empêche pas de compléter ou corriger une feuille.</p>
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Parcours</p><p className="mt-1 text-2xl font-bold">{courseCount}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Feuilles créées</p><p className="mt-1 text-2xl font-bold">{reportSheets.length}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Terminées / transmises</p><p className="mt-1 text-2xl font-bold">{completedSheets.length}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Incomplètes</p><p className="mt-1 text-2xl font-bold">{incompleteSheets.length}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">En cours</p><p className="mt-1 text-2xl font-bold">{inProgressSheets.length}</p></div>
              <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Manquantes estimées</p><p className="mt-1 text-2xl font-bold">{missingSheets}</p></div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <p className="text-sm text-slate-700">Total enregistré : <strong>{totalRecordedScore} points</strong> · <strong>{totalRecordedSpots} spots</strong> · <strong>{totalRecordedTargets} cibles au parcours</strong> · <strong>{totalRecordedArrows} flèches tirées</strong> (cumul des fiches)</p>
              <Link href={`/activites/${activityId}/feuilles-de-marque`} className="text-sm font-semibold text-blue-800 underline">Consulter et modifier les feuilles →</Link>
            </div>
            {trainingSheetSelection.duplicateCount > 0 && <p className="mt-3 text-sm text-amber-800">{trainingSheetSelection.duplicateCount} feuille(s) supplémentaire(s) détectée(s) : une seule feuille par participant et par parcours est retenue dans ce bilan.</p>}
            {activity.scoringEnabled === false && <p className="mt-3 text-sm text-amber-800">La saisie des scores est désactivée. Les feuilles existantes restent consultables, mais aucune nouvelle feuille ne peut être créée ni modifiée.</p>}
            {missingSheets > 0 && activity.scoringEnabled !== false && <p className="mt-3 text-sm text-amber-800">Certaines feuilles ne sont pas encore créées. Vous pouvez clôturer l’entraînement : les fiches manquantes ou incomplètes pourront être traitées ensuite.</p>}
          </section>
        )}

        {!editing && isTraining && Boolean(activity.closureHistory?.length) && (
          <section className="mt-5 rounded-xl border bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Historique des clôtures</h2>
            <p className="mt-1 text-sm text-slate-600">Chaque clôture et chaque réouverture est conservée. Une nouvelle clôture n&apos;efface jamais les précédentes.</p>
            <ol className="mt-3 space-y-3">
              {[...(activity.closureHistory ?? [])].reverse().map((entry, index) => (
                <li key={`${entry.completedAt ?? "legacy"}-${entry.reopenedAt ?? "closed"}-${index}`} className="rounded-lg bg-slate-50 p-3 text-sm">
                  <p><strong>Clôture :</strong> {entry.completedAt ? new Date(entry.completedAt).toLocaleString("fr-FR") : "Date antérieure inconnue"}</p>
                  <p className="mt-1"><strong>Réouverture :</strong> {entry.reopenedAt ? new Date(entry.reopenedAt).toLocaleString("fr-FR") : activity.status === "completed" ? "Non réouverte" : "Non renseignée"}</p>
                </li>
              ))}
            </ol>
          </section>
        )}

        {!editing && (
          <div className="mt-5 rounded-xl bg-white p-5 shadow-sm">
            {activity.description && <p className="text-sm text-slate-700">{activity.description}</p>}
            {activity.location && <p className="mt-2 text-sm text-slate-600">Lieu : {activity.location}</p>}
            {activity.endsAt && <p className="mt-2 text-sm text-slate-600">Fin : {new Date(activity.endsAt).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" })}</p>}
            <p className="mt-2 text-sm text-slate-600">Saisie des scores : {activity.scoringEnabled === false ? "désactivée" : "activée"}</p>
          </div>
        )}

        <section className="mt-8 grid gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-amber-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-semibold">Participants</h2>
            <p className="mt-2 text-sm text-slate-600">Ajoutez les archers présents ou les visiteurs et suivez leur participation.</p>
            <Link href={`/activites/${activityId}/participants`} className="mt-4 inline-block text-sm font-semibold text-amber-800 underline">Gérer les participants →</Link>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-5">
            <h2 className="text-lg font-semibold">Parcours et cibles</h2>
            <p className="mt-2 text-sm text-slate-600">Définissez le nombre de cibles ou choisissez l’entraînement libre, puis préparez les cibles simples ou composées.</p>
            <Link href={`/activites/${activityId}/parcours`} className="mt-4 inline-block text-sm font-semibold text-blue-800 underline">Configurer les parcours →</Link>
          </div>
          <div className="rounded-xl border border-blue-200 bg-white p-5">
            <h2 className="text-lg font-semibold">Feuilles de marque</h2>
            <p className="mt-2 text-sm text-slate-600">Consultez les résultats enregistrés. Ouvrir une fiche permet aussi de la modifier, même après la clôture de l’entraînement.</p>
            <Link href={`/activites/${activityId}/feuilles-de-marque`} className="mt-4 inline-block text-sm font-semibold text-blue-800 underline">Ouvrir les feuilles →</Link>
          </div>
        </section>
      </div>
    </main>
  );
}

export default function ActivityDetailPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl p-6"><p className="text-sm text-slate-500">Chargement de l&apos;entraînement…</p></main>}>
      <ActivityDetailContent />
    </Suspense>
  );
}
