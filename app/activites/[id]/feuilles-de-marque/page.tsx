"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityCourse, ActivityParticipant, ActivityTarget, ScoreSheet } from "@/lib/models";
import { getActivity, getActivityParticipants } from "@/lib/data/activity-service";
import { getActivityCourseData } from "@/lib/data/course-service";
import { completeTrainingScoreSheets, createMissingTrainingScoreSheets, listScoreSheetsForCourse, selectCanonicalTrainingScoreSheets, setScoreSheetEntryStatus } from "@/lib/data/score-sheet-service";
import { setScoreSheetTargetCountValidated } from "@/lib/data/score-sheet-target-validation-service";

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
  const [sheetsByCourse, setSheetsByCourse] = useState<Record<string, ScoreSheet[]>>({});
  const [isLoaded, setIsLoaded] = useState(false);
  const [creatingCourseId, setCreatingCourseId] = useState<string | null>(null);
  const [isCreatingAll, setIsCreatingAll] = useState(false);
  const [validatingSheetId, setValidatingSheetId] = useState<string | null>(null);
  const [validatingCourseId, setValidatingCourseId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [courseErrors, setCourseErrors] = useState<Record<string, string>>({});
  const [targetCountInputs, setTargetCountInputs] = useState<Record<string, string>>({});

  const refreshCourseSheets = useCallback(async (courseId: string) => {
    const records = await listScoreSheetsForCourse(activityId, courseId);
    setSheetsByCourse((current) => ({ ...current, [courseId]: records }));
  }, [activityId]);

  const refreshAllSheets = useCallback(async (courseList: ActivityCourse[]) => {
    const entries = await Promise.all(courseList.map(async (course) => [
      course.id,
      await listScoreSheetsForCourse(activityId, course.id),
    ] as const));
    setSheetsByCourse(Object.fromEntries(entries));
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
        const allSheets = await Promise.all(courseData.courses.map(async (course) => [
          course.id,
          await listScoreSheetsForCourse(activityId, course.id),
        ] as const));
        if (!active) return;
        setActivity(currentActivity ?? null);
        setCourses(courseData.courses);
        setTargets(courseData.targets);
        setParticipants(savedParticipants);
        setSheetsByCourse(Object.fromEntries(allSheets));
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger les feuilles de marque.");
      } finally {
        if (active) setIsLoaded(true);
      }
    }
    void load();
    return () => { active = false; };
  }, [activityId]);

  const eligibleParticipants = useMemo(
    () => participants.filter((participant) => participant.status !== "withdrawn"),
    [participants],
  );
  const isTraining = activity?.type === "individual_training" || activity?.type === "collective_training" || activity?.type === "open_training";

  function courseSheets(courseId: string) {
    const records = sheetsByCourse[courseId] ?? [];
    return isTraining
      ? selectCanonicalTrainingScoreSheets(records, eligibleParticipants.map((participant) => participant.id)).sheets
      : records;
  }

  function participantSheets(courseId: string) {
    return new Map(courseSheets(courseId)
      .filter((sheet) => sheet.activityParticipantId)
      .map((sheet) => [sheet.activityParticipantId!, sheet]));
  }

  async function createMissingSheets(course: ActivityCourse) {
    if (creatingCourseId || isCreatingAll || activity?.scoringEnabled === false) return;
    setCreatingCourseId(course.id);
    setError("");
    setCourseErrors((current) => ({ ...current, [course.id]: "" }));
    try {
      await createMissingTrainingScoreSheets(activityId, course.id);
      await refreshCourseSheets(course.id);
    } catch (reason) {
      setCourseErrors((current) => ({
        ...current,
        [course.id]: reason instanceof Error ? reason.message : "La création des feuilles a échoué.",
      }));
    } finally {
      setCreatingCourseId(null);
    }
  }

  async function createAllMissingSheets() {
    if (isCreatingAll || creatingCourseId || activity?.scoringEnabled === false) return;
    setIsCreatingAll(true);
    setError("");
    const failures: string[] = [];
    for (const course of courses) {
      try {
        await createMissingTrainingScoreSheets(activityId, course.id);
      } catch (reason) {
        failures.push(`${course.name} : ${reason instanceof Error ? reason.message : "création impossible"}`);
      }
    }
    try {
      await refreshAllSheets(courses);
    } catch (reason) {
      failures.push(reason instanceof Error ? reason.message : "Impossible d'actualiser les fiches.");
    }
    setCourseErrors(Object.fromEntries(failures.map((message, index) => [`failure-${index}`, message])));
    setIsCreatingAll(false);
  }

  async function validateOneSheet(courseId: string, sheet: ScoreSheet) {
    if (validatingSheetId || validatingCourseId || activity?.scoringEnabled === false) return;
    setValidatingSheetId(sheet.id);
    setError("");
    try {
      const course = courses.find((item) => item.id === courseId);
      if (activity?.type === "individual_training" && course?.targetMode === "open" && !sheet.validatedTargetCount) {
        const count = targetCountInputs[sheet.id];
        if (!count) throw new Error("Indiquez le nombre de cibles effectivement tirées avant de valider cette feuille.");
        await setScoreSheetTargetCountValidated(sheet.id, Number(count));
      }
      await setScoreSheetEntryStatus(sheet.id, "completed");
      await refreshCourseSheets(courseId);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La validation de la feuille a échoué.");
    } finally {
      setValidatingSheetId(null);
    }
  }

  async function validateAllSheets(course: ActivityCourse) {
    if (validatingCourseId || validatingSheetId || activity?.scoringEnabled === false) return;
    const pending = courseSheets(course.id).some((sheet) => sheet.status === "in_progress" || sheet.status === "incomplete");
    if (!pending || !window.confirm(`Valider toutes les fiches encore en cours ou incomplètes du parcours « ${course.name} » ?`)) return;
    setValidatingCourseId(course.id);
    setError("");
    try {
      if (activity?.type === "individual_training" && course.targetMode === "open") {
        const pendingSheets = courseSheets(course.id).filter((sheet) => sheet.status === "in_progress" || sheet.status === "incomplete");
        for (const sheet of pendingSheets) {
          if (sheet.validatedTargetCount) continue;
          const count = targetCountInputs[sheet.id];
          if (!count) throw new Error(`Indiquez le nombre final de cibles pour la feuille de ${sheet.archerIdentity ? `${sheet.archerIdentity.firstName} ${sheet.archerIdentity.lastName}` : "cet archer"} avant la validation groupée.`);
          await setScoreSheetTargetCountValidated(sheet.id, Number(count));
        }
      }
      const completed = await completeTrainingScoreSheets(activityId, course.id);
      await refreshCourseSheets(course.id);
      if (completed.length === 0) setError("Aucune fiche en attente de validation.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "La validation collective des feuilles a échoué.");
    } finally {
      setValidatingCourseId(null);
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
          {isTraining && <p className="mt-3 text-sm text-gray-600">Chaque parcours possède sa propre fiche par participant. Tous les parcours de cet entraînement sont présentés ci-dessous.</p>}
        </header>

        {error && <p role="alert" className="mt-5 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}

        {courses.length === 0 ? (
          <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
            <p className="text-gray-700">Aucun parcours n&apos;a encore été créé pour cette activité.</p>
            <Link href={`/activites/${activityId}/parcours`} className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">Créer les parcours</Link>
          </section>
        ) : !isTraining ? (
          <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
            <p className="text-gray-700">La gestion des fiches de compétition sera activée dans une étape dédiée. Les fonctions de saisie d&apos;entraînement restent indépendantes de ce processus.</p>
          </section>
        ) : (
          <>
            <section className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-5 shadow-sm">
              <div>
                <h2 className="font-semibold">Création des fiches</h2>
                <p className="mt-1 text-sm text-gray-600">{courses.length} parcours · {eligibleParticipants.length} participant(s) actif(s) · une fiche par participant et par parcours.</p>
              </div>
              <button type="button" onClick={() => void createAllMissingSheets()} disabled={isCreatingAll || Boolean(creatingCourseId) || activity.scoringEnabled === false || eligibleParticipants.length === 0} className="rounded-lg bg-blue-700 px-4 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-gray-300">
                {isCreatingAll ? "Création de toutes les fiches..." : "Créer les fiches manquantes de tous les parcours"}
              </button>
            </section>

            {Object.entries(courseErrors).filter(([, message]) => Boolean(message)).map(([key, message]) => (
              <p key={key} role="alert" className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{message}</p>
            ))}

            {activity.scoringEnabled === false && <p className="mt-4 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">La saisie des scores est désactivée pour cette activité. Les feuilles existantes restent consultables, mais aucune nouvelle feuille ne peut être créée.</p>}

            {courses.map((course) => {
              const courseTargets = targets.filter((target) => target.courseId === course.id)
                .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }));
              const visibleSheets = courseSheets(course.id);
              const sheetsByParticipant = participantSheets(course.id);
              const missingCount = eligibleParticipants.filter((participant) => !sheetsByParticipant.has(participant.id)).length;
              const duplicates = selectCanonicalTrainingScoreSheets(sheetsByCourse[course.id] ?? [], eligibleParticipants.map((participant) => participant.id)).duplicateCount;
              return (
                <section key={course.id} className="mt-6 rounded-xl bg-white p-5 shadow-sm">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-bold">{course.order}. {course.name}</h2>
                      {course.description && <p className="mt-1 text-sm text-gray-600">{course.description}</p>}
                      <p className="mt-2 text-sm text-gray-600">{courseTargets.length} cible(s) dans ce parcours · {sheetsByParticipant.size} / {eligibleParticipants.length} fiche(s) créée(s)</p>
                      {activity.type === "individual_training" && course.targetMode === "open" && <p className="mt-2 text-xs text-amber-800">Renseignez le nombre final de cibles pour chaque feuille ci-dessous. Vous pourrez ensuite valider les feuilles une par une ou toutes ensemble.</p>}
                      {activity.type === "collective_training" && course.targetMode === "open" && (!course.validatedTargetCount || !course.targetCountValidatedAt) && <p className="mt-2 text-xs text-amber-800">Le nombre final commun n’est pas encore validé. <Link href={`/activites/${activityId}/parcours`} className="font-semibold underline">Valider le nombre commun dans le parcours</Link> avant la validation groupée.</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => void createMissingSheets(course)} disabled={missingCount === 0 || Boolean(creatingCourseId) || isCreatingAll || activity.scoringEnabled === false} className="rounded-lg border border-blue-700 px-3 py-2 text-sm font-semibold text-blue-700 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400">
                        {creatingCourseId === course.id ? "Création..." : `Créer les fiches manquantes (${missingCount})`}
                      </button>
                      <button type="button" onClick={() => void validateAllSheets(course)} disabled={Boolean(validatingCourseId) || Boolean(validatingSheetId) || activity.scoringEnabled === false || !visibleSheets.some((sheet) => sheet.status === "in_progress" || sheet.status === "incomplete")} className="rounded-lg border border-indigo-300 px-3 py-2 text-sm font-semibold text-indigo-800 disabled:cursor-not-allowed disabled:text-gray-400">
                        {validatingCourseId === course.id ? "Validation..." : "Valider les fiches en attente"}
                      </button>
                    </div>
                  </div>
                  {duplicates > 0 && <p className="mt-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{duplicates} fiche(s) supplémentaire(s) détectée(s) ; une seule fiche courante par participant est présentée.</p>}
                  {eligibleParticipants.length === 0 ? (
                    <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-gray-600">Aucun participant n&apos;est actuellement inscrit à cette activité.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-gray-100">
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
                                  <div className="min-w-32 text-sm text-slate-700">
                                    <p className="font-semibold">{sheet.scoreTotal === undefined ? "Score non calculé" : `${sheet.scoreTotal} points`}</p>
                                    <p className="text-xs text-slate-500">{sheet.spotCount === undefined ? "Spots non calculés" : `${sheet.spotCount} spot(s)`}</p>
                                    <p className="text-xs text-slate-500">{sheet.targetsShot === undefined ? "Cibles non calculées" : `${sheet.targetsShot} cible(s)`} · {sheet.arrowsShot === undefined ? "Flèches non calculées" : `${sheet.arrowsShot} flèche(s) tirée(s)`}</p>
                                    {activity.type === "individual_training" && course.targetMode === "open" && (sheet.status === "in_progress" || sheet.status === "incomplete") && !sheet.validatedTargetCount && <label className="mt-2 block text-xs font-medium text-slate-700">Nombre final de cibles<input type="number" min="1" max={courseTargets.length} value={targetCountInputs[sheet.id] ?? ""} onChange={(event) => setTargetCountInputs((current) => ({ ...current, [sheet.id]: event.target.value }))} className="mt-1 block w-28 rounded border px-2 py-1 text-sm" /></label>}
                                    {sheet.validatedTargetCount !== undefined && <p className="mt-1 text-xs font-semibold text-emerald-700">{sheet.validatedTargetCount} cible(s) validée(s) pour cet archer</p>}
                                  </div>
                                  <Link href={`/activites/${activityId}/feuilles-de-marque/${sheet.id}`} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800">Ouvrir la feuille</Link>
                                  {(sheet.status === "in_progress" || sheet.status === "incomplete") && <button type="button" onClick={() => void validateOneSheet(course.id, sheet)} disabled={Boolean(validatingSheetId) || Boolean(validatingCourseId) || activity.scoringEnabled === false} className="rounded-lg border border-indigo-300 px-3 py-2 text-sm font-medium text-indigo-800 disabled:opacity-50">{validatingSheetId === sheet.id ? "Validation..." : "Valider cette fiche"}</button>}
                                </>
                              ) : <span className="text-sm text-gray-500">Fiche non créée pour ce parcours</span>}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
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
