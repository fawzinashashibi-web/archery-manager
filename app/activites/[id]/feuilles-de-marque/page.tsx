
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type Activity = {
  id: string;
  title: string;
  type: string;
};

type ActivityCourse = {
  id: string;
  activityId: string;
  name: string;
  order: number;
  targetCount?: number;
};

type ActivityTarget = {
  id: string;
  activityId: string;
  courseId: string;
  number: string;
  targetTypeId: string;
};

type ActivityParticipantStatus =
  | "registered"
  | "present"
  | "withdrawn"
  | "completed";

type ActivityParticipant = {
  id: string;
  activityId: string;
  archerProfileId: string;
  status: ActivityParticipantStatus;
};

type SavedArcher = {
  id: string;
  firstName: string;
  lastName: string;
  recordStatus?: "complete" | "provisional";
};

type ScoreSheetStatus =
  | "in_progress"
  | "completed"
  | "submitted"
  | "verified"
  | "validated"
  | "disputed"
  | "corrected";

type ScoreSheet = {
  id: string;
  activityId: string;
  courseId: string;
  archerProfileId: string;
  activityParticipantId?: string;
  pelotonId?: string;
  status: ScoreSheetStatus;
  recordedByPersonId?: string;
  createdAt: string;
  updatedAt?: string;
  submittedAt?: string;
  verifiedAt?: string;
  validatedAt?: string;
};

const ACTIVITIES_KEY = "archery-manager-activities";
const COURSES_KEY = "archery-manager-activity-courses";
const TARGETS_KEY = "archery-manager-activity-targets";
const PARTICIPANTS_KEY = "archery-manager-activity-participants";
const ARCHERS_KEY = "archers";
const SCORE_SHEETS_KEY = "archery-manager-score-sheets";

function getStatusLabel(status: ScoreSheetStatus) {
  switch (status) {
    case "in_progress":
      return "En cours";
    case "completed":
      return "Terminée";
    case "submitted":
      return "Transmise";
    case "verified":
      return "Vérifiée";
    case "validated":
      return "Validée";
    case "disputed":
      return "Contestée";
    case "corrected":
      return "Corrigée";
    default:
      return status;
  }
}

function getStatusColor(status: ScoreSheetStatus) {
  switch (status) {
    case "validated":
      return "bg-green-100 text-green-800";
    case "verified":
    case "submitted":
      return "bg-blue-100 text-blue-800";
    case "disputed":
      return "bg-red-100 text-red-800";
    case "completed":
    case "corrected":
      return "bg-purple-100 text-purple-800";
    default:
      return "bg-amber-100 text-amber-800";
  }
}

function ActivityScoreSheetsContent() {
  const params = useParams<{ id: string }>();
  const activityId = params.id;

  const [activity, setActivity] = useState<Activity | null>(null);
  const [courses, setCourses] = useState<ActivityCourse[]>([]);
  const [targets, setTargets] = useState<ActivityTarget[]>([]);
  const [participants, setParticipants] = useState<ActivityParticipant[]>([]);
  const [archers, setArchers] = useState<SavedArcher[]>([]);
  const [scoreSheets, setScoreSheets] = useState<ScoreSheet[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [isLoaded, setIsLoaded] = useState(false);

  useEffect(() => {
    const savedActivities = JSON.parse(
      localStorage.getItem(ACTIVITIES_KEY) || "[]"
    ) as Activity[];

    const savedCourses = JSON.parse(
      localStorage.getItem(COURSES_KEY) || "[]"
    ) as ActivityCourse[];

    const savedTargets = JSON.parse(
      localStorage.getItem(TARGETS_KEY) || "[]"
    ) as ActivityTarget[];

    const savedParticipants = JSON.parse(
      localStorage.getItem(PARTICIPANTS_KEY) || "[]"
    ) as ActivityParticipant[];

    const savedArchers = JSON.parse(
      localStorage.getItem(ARCHERS_KEY) || "[]"
    ) as SavedArcher[];

    const savedScoreSheets = JSON.parse(
      localStorage.getItem(SCORE_SHEETS_KEY) || "[]"
    ) as ScoreSheet[];

    const currentActivity =
      savedActivities.find((item) => item.id === activityId) || null;

    const activityCourses = savedCourses
      .filter((course) => course.activityId === activityId)
      .sort((a, b) => a.order - b.order);

    setActivity(currentActivity);
    setCourses(activityCourses);
    setTargets(
      savedTargets.filter((target) => target.activityId === activityId)
    );
    setParticipants(
      savedParticipants.filter(
        (participant) => participant.activityId === activityId
      )
    );
    setArchers(savedArchers);
    setScoreSheets(savedScoreSheets);

    if (activityCourses.length > 0) {
      setSelectedCourseId(activityCourses[0].id);
    }

    setIsLoaded(true);
  }, [activityId]);

  const selectedCourse = useMemo(
    () => courses.find((course) => course.id === selectedCourseId),
    [courses, selectedCourseId]
  );

  const courseTargets = useMemo(
    () =>
      targets
        .filter((target) => target.courseId === selectedCourseId)
        .sort((a, b) =>
          a.number.localeCompare(b.number, undefined, { numeric: true })
        ),
    [targets, selectedCourseId]
  );

  const eligibleParticipants = useMemo(
    () =>
      participants.filter(
        (participant) => participant.status !== "withdrawn"
      ),
    [participants]
  );

  const courseScoreSheets = useMemo(
    () =>
      scoreSheets.filter(
        (sheet) =>
          sheet.activityId === activityId &&
          sheet.courseId === selectedCourseId
      ),
    [scoreSheets, activityId, selectedCourseId]
  );

  const missingSheetsCount = useMemo(() => {
    return eligibleParticipants.filter(
      (participant) =>
        !courseScoreSheets.some(
          (sheet) =>
            sheet.archerProfileId === participant.archerProfileId
        )
    ).length;
  }, [eligibleParticipants, courseScoreSheets]);

  function getArcher(archerId: string) {
    return archers.find((archer) => archer.id === archerId);
  }

  function getArcherName(archerId: string) {
    const archer = getArcher(archerId);

    if (!archer) {
      return "Archer introuvable";
    }

    return `${archer.firstName} ${archer.lastName}`;
  }

  function createMissingSheets() {
    if (!selectedCourse) {
      return;
    }

    const now = new Date().toISOString();

    const existingArcherIds = new Set(
      scoreSheets
        .filter(
          (sheet) =>
            sheet.activityId === activityId &&
            sheet.courseId === selectedCourse.id
        )
        .map((sheet) => sheet.archerProfileId)
    );

    const newSheets: ScoreSheet[] = eligibleParticipants
      .filter(
        (participant) =>
          !existingArcherIds.has(participant.archerProfileId)
      )
      .map((participant) => ({
        id: crypto.randomUUID(),
        activityId,
        courseId: selectedCourse.id,
        archerProfileId: participant.archerProfileId,
        activityParticipantId: participant.id,
        status: "in_progress",
        createdAt: now,
      }));

    if (newSheets.length === 0) {
      return;
    }

    const updatedSheets = [...scoreSheets, ...newSheets];

    localStorage.setItem(
      SCORE_SHEETS_KEY,
      JSON.stringify(updatedSheets)
    );

    setScoreSheets(updatedSheets);
  }

  if (!isLoaded) {
    return (
      <main className="mx-auto max-w-5xl p-6">
        <p className="text-gray-600">Chargement...</p>
      </main>
    );
  }

  if (!activity) {
    return (
      <main className="mx-auto max-w-5xl p-6">
        <p className="text-gray-700">Activité introuvable.</p>
        <Link
          href="/activites"
          className="mt-4 inline-block text-blue-700 hover:underline"
        >
          Retour aux activités
        </Link>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href={`/activites/${activityId}`}
          className="text-sm text-blue-700 hover:underline"
        >
          ← Retour à l'activité
        </Link>

        <header className="mt-5 rounded-xl bg-white p-5 shadow-sm md:p-7">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-700">
            Gestion de l'activité
          </p>

          <h1 className="mt-2 text-2xl font-bold md:text-3xl">
            Feuilles de marque
          </h1>

          <p className="mt-2 text-gray-600">{activity.title}</p>
        </header>

        {courses.length === 0 ? (
          <section className="mt-6 rounded-xl bg-white p-6 shadow-sm">
            <p className="text-gray-700">
              Aucun parcours n'a encore été créé pour cette activité.
            </p>

            <Link
              href={`/activites/${activityId}/parcours`}
              className="mt-4 inline-block rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              Créer les parcours
            </Link>
          </section>
        ) : (
          <>
            <section className="mt-6 rounded-xl bg-white p-5 shadow-sm">
              <label
                htmlFor="course"
                className="block text-sm font-semibold text-gray-700"
              >
                Parcours concerné
              </label>

              <select
                id="course"
                value={selectedCourseId}
                onChange={(event) =>
                  setSelectedCourseId(event.target.value)
                }
                className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-3"
              >
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.name}
                  </option>
                ))}
              </select>

              {selectedCourse && (
                <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="rounded-lg bg-slate-50 p-4">
                    <p className="text-sm text-gray-500">Participants</p>
                    <p className="mt-1 text-2xl font-bold">
                      {eligibleParticipants.length}
                    </p>
                  </div>

                  <div className="rounded-lg bg-slate-50 p-4">
                    <p className="text-sm text-gray-500">Cibles du parcours</p>
                    <p className="mt-1 text-2xl font-bold">
                      {courseTargets.length}
                    </p>
                  </div>

                  <div className="rounded-lg bg-slate-50 p-4">
                    <p className="text-sm text-gray-500">Feuilles créées</p>
                    <p className="mt-1 text-2xl font-bold">
                      {courseScoreSheets.length}
                    </p>
                  </div>
                </div>
              )}

              <div className="mt-5 border-t border-gray-100 pt-5">
                <p className="text-sm text-gray-600">
                  Chaque participant doit disposer d'une feuille individuelle
                  pour ce parcours.
                </p>

                <button
                  type="button"
                  onClick={createMissingSheets}
                  disabled={missingSheetsCount === 0}
                  className="mt-3 rounded-lg bg-blue-700 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-gray-300"
                >
                  Créer les feuilles manquantes ({missingSheetsCount})
                </button>

                {missingSheetsCount === 0 && (
                  <p className="mt-2 text-sm text-green-700">
                    Tous les participants disposent déjà d'une feuille pour
                    ce parcours.
                  </p>
                )}
              </div>
            </section>

            <section className="mt-6 rounded-xl bg-white p-5 shadow-sm">
              <h2 className="text-lg font-bold">
                Feuilles individuelles
              </h2>

              {eligibleParticipants.length === 0 ? (
                <p className="mt-4 rounded-lg bg-slate-50 p-4 text-sm text-gray-600">
                  Aucun participant n'est actuellement inscrit à cette
                  activité.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-gray-100">
                  {eligibleParticipants.map((participant) => {
                    const archer = getArcher(
                      participant.archerProfileId
                    );

                    const sheet = courseScoreSheets.find(
                      (item) =>
                        item.archerProfileId ===
                        participant.archerProfileId
                    );

                    return (
                      <div
                        key={participant.id}
                        className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="font-semibold">
                            {getArcherName(participant.archerProfileId)}
                          </p>

                          {archer?.recordStatus === "provisional" && (
                            <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800">
                              Profil provisoire
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-3">
                          {sheet ? (
                            <>
                              <span
                                className={`rounded-full px-3 py-1 text-xs font-medium ${getStatusColor(
                                  sheet.status
                                )}`}
                              >
                                {getStatusLabel(sheet.status)}
                              </span>

                              <Link
                                href={`/activites/${activityId}/feuilles-de-marque/${sheet.id}`}
                                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
                              >
                                Ouvrir la feuille
                              </Link>
                            </>
                          ) : (
                            <span className="text-sm text-gray-500">
                              Feuille non créée
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="mt-6 rounded-xl border border-blue-100 bg-blue-50 p-4">
              <p className="text-sm text-blue-900">
                Les feuilles sont individuelles : chaque archer dispose de
                sa propre feuille pour chaque parcours. La saisie des scores
                sera effectuée depuis la feuille correspondante.
              </p>
            </section>
          </>
        )}
      </div>
    </main>
  );
}

export default function ActivityScoreSheetsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-5xl p-6">
          <p className="text-gray-600">Chargement des feuilles de marque...</p>
        </main>
      }
    >
      <ActivityScoreSheetsContent />
    </Suspense>
  );
}
