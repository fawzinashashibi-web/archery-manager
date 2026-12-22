"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityCourse, ActivityParticipant, ActivityTarget, ScoreSheet } from "@/lib/models";
import { getActivity, getActivityParticipants } from "@/lib/data/activity-service";
import { getActivityCourseData, validateOpenCourseTargetCount } from "@/lib/data/course-service";
import { completeTrainingScoreSheets, createMissingTrainingScoreSheets, listScoreSheetsForCourse, selectCanonicalTrainingScoreSheets, setScoreSheetEntryStatus } from "@/lib/data/score-sheet-service";

function statusLabel(status: ScoreSheet["status"]): string {
  const labels: Record<ScoreSheet["status"], string> = {
    in_progress: "En cours",
    incomplete: "Incomplète",
    completed: "Terminée",
    submitted: "Transmise",
    verified: "Vérifiée",
    validated: "Validée",
    disputed: "Contestée",
    corrected: "Corrigée",
  };
  return labels[status];
}

function participantName(participant: ActivityParticipant): string {
  const identity = participant.identitySnapshot ?? participant.visitorIdentity;
  if (identity) return `${identity.firstName} ${identity.lastName}`;
  return "Identité indisponible";
}

function ActivityScoreSheetsContent() {
  const params = useParams<{ id: string }>();
  const activityId = params.id;
  const [activity, setActivity] = useState<Activity | null>(null);
  const [courses, setCourses] = useState<ActivityCourse[]>([]);
  const [targets, setTargets] = useState<ActivityTarget[]>([]);
  const [participants, setParticipants] = useState<ActivityParticipant[]>([]);
  const [scoreSheets, setScoreSheets] = useState<ScoreSheet[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [isLoaded, setIsLoaded] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [isValidatingCourseCount, setIsValidatingCourseCount] = useState(false);
  const [validatingSheetId, setValidatingSheetId] = useState<string | null>(null);
  const [error, setError] = useState("");

  const refreshSheets = useCallback(async (courseId: string) => {
    if (!courseId) {
      setScoreSheets([]);
      return;
    }
    const records = await listScoreSheetsForCourse(activityId, courseId);
    setScoreSheets(records);
  }, [activityId]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [currentActivity, courseData, savedParticipants] = await Promise.all([
          getActivity(activityId),
          getActivityCourseData(activityId),
          getActivityParticipants(activityId),
        ]);
        if (!active) return;
        setActivity(currentActivity ?? null);
        setCourses(courseData.courses);
        setTargets(courseData.targets);
        setParticipants(savedParticipants);
        const firstCourseId = courseData.courses[0]?.id ?? "";
        setSelectedCourseId(firstCourseId);
        if (firstCourseId) {
          const records = await listScoreSheetsForCourse(activityId, firstCourseId);
          if (active) setScoreSheets(records);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les feuilles de marque.");
      } finally {
        if (active) setIsLoaded(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [activityId]);

  useEffect(() => {
    if (!isLoaded || !selectedCourseId) return;
    let active = true;
    void listScoreSheetsForCourse(activityId, selectedCourseId)
      .then((records) => { if (active) setScoreSheets(records); })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les feuilles."); });
    return () => { active = false; };
  }, [activityId, isLoaded, selectedCourseId]);

  const selectedCourse = useMemo(
    () => courses.find((course) => course.id === selectedCourseId),
    [courses, selectedCourseId],
  );
  const courseTargets = useMemo(
    () => targets.filter((target) => target.courseId === selectedCourseId)
      .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })),
    [targets, selectedCourseId],
  );
  const eligibleParticipants = useMemo(
    () => participants.filter((participant) => participant.status !== "withdrawn"),
    [participants],
  );
  const isTraining = activity?.type === "individual_training" || activity?.type === "collective_training" || activity?.type === "open_training";
  const trainingSheetSelection = useMemo(() => selectCanonicalTrainingScoreSheets(scoreSheets, eligibleParticipants.map((participant) => participant.id)), [scoreSheets, eligibleParticipants]);
  const visibleSheets = isTraining ? trainingSheetSelection.sheets : scoreSheets;
  const sheetsByParticipant = useMemo(
    () => new Map(visibleSheets.filter((sheet) => sheet.activityParticipantId).map((sheet) => [sheet.activityParticipantId!, sheet])),
    [visibleSheets],
  );
  const missingSheetsCount = eligibleParticipants.filter((participant) => !sheetsByParticipant.has(participant.id)).length;

  async function createMissingSheets() {
    if (!selectedCourse || isCreating || activity?.scoringEnabled === false) return;
    setIsCreating(true);
    setError("");
    try {
      await createMissingTrainingScoreSheets(activityId, selectedCourse.id);
      await refreshSheets(selectedCourse.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La création des feuilles a échoué.");
    } finally {
      setIsCreating(false);
    }
  }

  async function validateOneSheet(sheet: ScoreSheet) {
    if (!selectedCourse || validatingSheetId || isValidating || activity?.scoringEnabled === false) return;
    setValidatingSheetId(sheet.id);
    setError("");
    try {
      await setScoreSheetEntryStatus(sheet.id, "completed");
      await refreshSheets(selectedCourse.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La validation de la feuille a échoué.");
    } finally {
      setValidatingSheetId(null);
    }
  }

  async function validateSharedOpenTargetCount() {
    if (!selectedCourse || selectedCourse.targetMode !== "open" || !activity || activity.status !== "completed" || isValidatingCourseCount || courseTargets.length === 0) return;
    if (!window.confirm(`Valider les ${courseTargets.length} cibles communes de ce parcours Open ? Ce nombre sera appliqué à toutes les feuilles du groupe.`)) return;
    setIsValidatingCourseCount(true);
    setError("");
    try {
      await validateOpenCourseTargetCount(selectedCourse.id);
      const refreshed = await getActivityCourseData(activityId);
      setCourses(refreshed.courses);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La validation du nombre commun de cibles a échoué.");
    } finally {
      setIsValidatingCourseCount(false);
    }
  }

  async function validateAllSheets() {
    if (!selectedCourse || isValidating || validatingSheetId || activity?.scoringEnabled === false) return;
    if (!window.confirm("Valider toutes les fiches encore en cours ou incomplètes de ce parcours ? Chaque fiche conservera son propre score et, en mode Open, son nombre personnel de cibles tirées.")) return;
    setIsValidating(true);
    setError("");
    try {
      const completed = await completeTrainingScoreSheets(activityId, selectedCourse.id);
      await refreshSheets(selectedCourse.id);
      if (completed.length === 0) setError("Aucune fiche en attente de validation.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La validation collective des feuilles a échoué.");
    } finally {
      setIsValidating(false);
    }
  }

  if (!isLoaded) {
    return <main className="mx-auto max-w-5xl p-6"><p className="text-gray-600">Chargement...</p></main>;
  }
  if (!activity) {
    return (
      <main className="mx-auto max-w-5xl p-6">
        <p className="text-gray-700">Activité introuvable.</p>
        <Link href="/activites" className="mt-4 inline-block text-blue-700 hover:underline">Retour aux activités</Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-8">
      <div className="mx-auto max-w-5xl">
        <Link href={`/activites/${activityId}`} className="text-sm text-blue-700 hover:underline">← Retour à l&apos;activité</Link>
        <header className="mt-5 rounded-xl bg-white p-5 shadow-sm md:p-7">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-700">Gestion de l&apos;activité</p>
          <h1 className="mt-2 text-2xl font-bold md:text-3xl">Feuilles de marque</h1>
          <p className="mt-2 text-gray-600">{activity.title}</p>
        </header>

        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        {courses.length === 0 ? (
          <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
            <p className="text-gray-700">Aucun parcours n&apos;a encore été créé pour cette activité.</p>
            <Link href={`/activites/${activityId}/parcours`} className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">Créer les parcours</Link>
          </section>
        ) : (
          <>
            <section className="mt-6 rounded-xl bg-white p-5 shadow-sm">
              <label htmlFor="course" className="block text-sm font-semibold text-gray-700">Parcours concerné</label>
              <select id="course" value={selectedCourseId} onChange={(event) => setSelectedCourseId(event.target.value)} className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-3">
                {courses.map((course) => <option key={course.id} value={course.id}>{course.name}</option>)}
              </select>

              {selectedCourse && (
                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-gray-500">Participants</p><p className="mt-1 text-2xl font-bold">{eligibleParticipants.length}</p></div>
                  <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-gray-500">Cibles du parcours</p><p className="mt-1 text-2xl font-bold">{courseTargets.length}</p></div>
                  <div className="rounded-lg bg-slate-50 p-4"><p className="text-sm text-gray-500">Feuilles créées</p><p className="mt-1 text-2xl font-bold">{sheetsByParticipant.size}</p></div>
                </div>
              )}

              {isTraining && trainingSheetSelection.duplicateCount > 0 && <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{trainingSheetSelection.duplicateCount} feuille(s) supplémentaire(s) détectée(s). Une seule feuille par participant est retenue pour ce parcours.</p>}
              {isTraining ? (
                <div className="mt-5 border-t border-gray-100 pt-5">
                  <p className="text-sm text-gray-600">Une feuille individuelle est créée pour chaque participant actif, y compris les visiteurs sans profil permanent.</p>
                  <button type="button" onClick={() => void createMissingSheets()} disabled={missingSheetsCount === 0 || isCreating || activity.scoringEnabled === false} className="mt-3 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-gray-300">
                    {isCreating ? "Création..." : `Créer les feuilles manquantes (${missingSheetsCount})`}
                  </button>
                  {isTraining && (
                    <div className="mt-5 rounded-lg border border-indigo-200 bg-indigo-50 p-4">
                      <p className="text-sm text-indigo-950">{selectedCourse?.targetMode === "open" ? "En parcours Open collectif, le parcours est partagé : le marqueur valide une seule fois le nombre final de cibles, identique pour toutes les feuilles du groupe." : "Vous pouvez valider chaque fiche individuellement ou valider en une seule opération toutes les fiches encore en cours ou incomplètes de ce parcours."}</p>
                      {selectedCourse?.targetMode === "open" && activity.status === "completed" && (
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          {selectedCourse.targetCountValidatedAt
                            ? <span className="text-sm font-semibold text-emerald-800">Nombre commun validé : {selectedCourse.validatedTargetCount ?? courseTargets.length} cible(s).</span>
                            : <button type="button" onClick={() => void validateSharedOpenTargetCount()} disabled={isValidatingCourseCount || courseTargets.length === 0} className="rounded-lg border border-indigo-400 px-3 py-2 text-sm font-semibold text-indigo-900 disabled:opacity-50">{isValidatingCourseCount ? "Validation du parcours..." : `Valider les ${courseTargets.length} cibles communes`}</button>}
                        </div>
                      )}
                      <button type="button" onClick={() => void validateAllSheets()} disabled={isValidating || Boolean(validatingSheetId) || activity.scoringEnabled === false || (activity.type === "collective_training" && selectedCourse?.targetMode === "open" && !selectedCourse.targetCountValidatedAt) || !visibleSheets.some((sheet) => sheet.status === "in_progress" || sheet.status === "incomplete")} className="mt-3 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-gray-300">{isValidating ? "Validation en cours..." : "Valider toutes les fiches en attente"}</button>
                    </div>
                  )}
                  {activity.scoringEnabled === false && <p className="mt-2 text-sm text-amber-800">La saisie des scores est désactivée pour cette activité. Les feuilles existantes restent consultables, mais aucune nouvelle feuille ne peut être créée.</p>}
                  {eligibleParticipants.length > 0 && missingSheetsCount === 0 && activity.scoringEnabled !== false && <p className="mt-2 text-sm text-green-700">Tous les participants disposent déjà d&apos;une feuille pour ce parcours.</p>}
                </div>
              ) : (
                <p className="mt-5 border-t border-gray-100 pt-5 text-sm text-gray-600">
                  La gestion des fiches de compétition sera activée dans une étape dédiée. Les fonctions de saisie d&apos;entraînement restent indépendantes de ce processus.
                </p>
              )}
            </section>

            <section className="mt-6 rounded-xl bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold">Feuilles individuelles</h2>
              {eligibleParticipants.length === 0 ? (
                <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-gray-600">Aucun participant n&apos;est actuellement inscrit à cette activité.</p>
              ) : (
                <div className="mt-4 divide-y divide-gray-100">
                  {eligibleParticipants.map((participant) => {
                    const sheet = sheetsByParticipant.get(participant.id);
                    return (
                      <div key={participant.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="font-semibold">{participantName(participant)}</p>
                          {!participant.archerProfileId && <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800">Visiteur</span>}
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          {sheet ? (
                            <>
                              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium">{statusLabel(sheet.status)}</span>
                              {selectedCourse?.targetMode === "open" && selectedCourse.targetCountValidatedAt && <span className="text-xs text-indigo-700">{selectedCourse.validatedTargetCount ?? courseTargets.length} cible(s) communes validées</span>}
                              <div className="min-w-32 text-sm text-slate-700">
                                <p className="font-semibold">{sheet.scoreTotal === undefined ? "Score non calculé" : `${sheet.scoreTotal} points`}</p>
                                <p className="text-xs text-slate-500">{sheet.spotCount === undefined ? "Spots non calculés" : `${sheet.spotCount} spot(s)`}</p>
                                <p className="text-xs text-slate-500">{sheet.targetsShot === undefined ? "Cibles non calculées" : `${sheet.targetsShot} cible(s)`} · {sheet.arrowsShot === undefined ? "Flèches non calculées" : `${sheet.arrowsShot} flèche(s) tirée(s)`}</p>
                              </div>
                              <Link href={`/activites/${activityId}/feuilles-de-marque/${sheet.id}`} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">Ouvrir la feuille</Link>
                              {isTraining && (sheet.status === "in_progress" || sheet.status === "incomplete") && <button type="button" onClick={() => void validateOneSheet(sheet)} disabled={Boolean(validatingSheetId) || isValidating || activity.scoringEnabled === false || (activity.type === "collective_training" && selectedCourse?.targetMode === "open" && !selectedCourse.targetCountValidatedAt)} className="rounded-lg border border-indigo-300 px-3 py-2 text-sm font-medium text-indigo-800 disabled:opacity-50">{validatingSheetId === sheet.id ? "Validation..." : "Valider cette fiche"}</button>}
                            </>
                          ) : <span className="text-sm text-gray-500">Feuille non créée</span>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );
}

export default function ActivityScoreSheetsPage() {
  return (
    <Suspense fallback={<main className="mx-auto max-w-5xl p-6"><p className="text-gray-600">Chargement des feuilles de marque...</p></main>}>
      <ActivityScoreSheetsContent />
    </Suspense>
  );
}
