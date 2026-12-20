
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Activity = {
  id: string;
  title: string;
  type: string;
  status?: string;
};

type ActivityCourse = {
  id: string;
  activityId: string;
  name: string;
  order: number;
};

type SavedArcher = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  recordStatus?: "complete" | "provisional";
};

type ActivityParticipant = {
  id: string;
  activityId: string;
  archerProfileId: string;
  status: string;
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
  archerProfileId?: string;
  archerIdentity?: {
    firstName: string;
    lastName: string;
    birthDate?: string;
  };
  activityParticipantId?: string;
  status: ScoreSheetStatus;
  createdAt: string;
  updatedAt?: string;
};

const STORAGE_KEYS = {
  activities: "archery-manager-activities",
  courses: "archery-manager-activity-courses",
  archers: "archers",
  participants: "archery-manager-activity-participants",
  scoreSheets: "archery-manager-score-sheets",
};

const inputClass =
  "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100";

const statusLabels: Record<ScoreSheetStatus, string> = {
  in_progress: "En cours",
  completed: "Terminée",
  submitted: "Transmise",
  verified: "Vérifiée",
  validated: "Validée",
  disputed: "Contestée",
  corrected: "Corrigée",
};

export default function NewTrainingScoreSheetPage() {
  const router = useRouter();

  const [activities, setActivities] = useState<Activity[]>([]);
  const [courses, setCourses] = useState<ActivityCourse[]>([]);
  const [archers, setArchers] = useState<SavedArcher[]>([]);
  const [participants, setParticipants] = useState<ActivityParticipant[]>([]);
  const [scoreSheets, setScoreSheets] = useState<ScoreSheet[]>([]);

  const [activityId, setActivityId] = useState("");
  const [courseId, setCourseId] = useState("");

  const [archerChoice, setArcherChoice] = useState<"existing" | "visitor">(
    "existing"
  );
  const [archerProfileId, setArcherProfileId] = useState("");
  const [archerSearch, setArcherSearch] = useState("");

  const [visitorFirstName, setVisitorFirstName] = useState("");
  const [visitorLastName, setVisitorLastName] = useState("");
  const [visitorBirthDate, setVisitorBirthDate] = useState("");

  const [showNewSheetForm, setShowNewSheetForm] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    try {
      const storedActivities = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.activities) || "[]"
      ) as Activity[];

      const storedCourses = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.courses) || "[]"
      ) as ActivityCourse[];

      const storedArchers = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.archers) || "[]"
      ) as SavedArcher[];

      const storedParticipants = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.participants) || "[]"
      ) as ActivityParticipant[];

      const storedScoreSheets = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.scoreSheets) || "[]"
      ) as ScoreSheet[];

      setActivities(
        storedActivities.filter(
          (activity) =>
            activity.type === "individual_training" ||
            activity.type === "collective_training" ||
            activity.type === "open_training"
        )
      );

      setCourses(storedCourses);
      setArchers(storedArchers);
      setParticipants(storedParticipants);
      setScoreSheets(storedScoreSheets);
    } catch (error) {
      console.error("Erreur de chargement des données :", error);
      setMessage("Impossible de charger les données enregistrées.");
    } finally {
      setIsLoaded(true);
    }
  }, []);

  const availableCourses = useMemo(() => {
    return courses
      .filter((course) => course.activityId === activityId)
      .sort((a, b) => a.order - b.order);
  }, [courses, activityId]);

  const selectedArcher = useMemo(() => {
    return archers.find((archer) => archer.id === archerProfileId) || null;
  }, [archers, archerProfileId]);

  const filteredArchers = useMemo(() => {
    const search = archerSearch.trim().toLowerCase();

    if (!search) {
      return archers;
    }

    return archers.filter((archer) => {
      const fullName = `${archer.firstName} ${archer.lastName}`.toLowerCase();
      return fullName.includes(search);
    });
  }, [archers, archerSearch]);

  const trainingScoreSheets = useMemo(() => {
    const trainingActivityIds = new Set(activities.map((activity) => activity.id));

    return scoreSheets
      .filter((sheet) => trainingActivityIds.has(sheet.activityId))
      .sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt).getTime() -
          new Date(a.updatedAt || a.createdAt).getTime()
      );
  }, [scoreSheets, activities]);

  function getActivityTitle(id: string) {
    return activities.find((activity) => activity.id === id)?.title ||
      "Entraînement introuvable";
  }

  function getCourseName(id: string) {
    return courses.find((course) => course.id === id)?.name ||
      "Parcours introuvable";
  }

  function getArcherName(sheet: ScoreSheet) {
    if (sheet.archerIdentity) {
      return `${sheet.archerIdentity.firstName} ${sheet.archerIdentity.lastName}`;
    }

    if (sheet.archerProfileId) {
      const archer = archers.find(
        (item) => item.id === sheet.archerProfileId
      );

      if (archer) {
        return `${archer.firstName} ${archer.lastName}`;
      }
    }

    return "Archer non identifié";
  }

  function openScoreSheet(sheet: ScoreSheet) {
    router.push(
      `/activites/${sheet.activityId}/feuilles-de-marque/${sheet.id}`
    );
  }

  function handleActivityChange(value: string) {
    setActivityId(value);
    setCourseId("");
    setMessage("");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");

    if (!activityId) {
      setMessage("Veuillez sélectionner un entraînement.");
      return;
    }

    if (!courseId) {
      setMessage("Veuillez sélectionner un parcours.");
      return;
    }

    let archerIdentity: ScoreSheet["archerIdentity"];
    let selectedProfileId: string | undefined;

    if (archerChoice === "existing") {
      if (!selectedArcher) {
        setMessage("Veuillez sélectionner un archer.");
        return;
      }

      selectedProfileId = selectedArcher.id;

      archerIdentity = {
        firstName: selectedArcher.firstName,
        lastName: selectedArcher.lastName,
        birthDate: selectedArcher.birthDate,
      };
    } else {
      if (!visitorFirstName.trim() || !visitorLastName.trim()) {
        setMessage("Le prénom et le nom du visiteur sont obligatoires.");
        return;
      }

      archerIdentity = {
        firstName: visitorFirstName.trim(),
        lastName: visitorLastName.trim(),
        birthDate: visitorBirthDate || undefined,
      };
    }

    const existingSheets = JSON.parse(
      localStorage.getItem(STORAGE_KEYS.scoreSheets) || "[]"
    ) as ScoreSheet[];

    const matchingParticipant = selectedProfileId
      ? participants.find(
          (participant) =>
            participant.activityId === activityId &&
            participant.archerProfileId === selectedProfileId &&
            participant.status !== "withdrawn"
        )
      : undefined;

    const newSheet: ScoreSheet = {
      id: crypto.randomUUID(),
      activityId,
      courseId,
      archerProfileId: selectedProfileId,
      archerIdentity,
      activityParticipantId: matchingParticipant?.id,
      status: "in_progress",
      createdAt: new Date().toISOString(),
    };

    try {
      const updatedSheets = [...existingSheets, newSheet];

      localStorage.setItem(
        STORAGE_KEYS.scoreSheets,
        JSON.stringify(updatedSheets)
      );

      router.push(
        `/activites/${activityId}/feuilles-de-marque/${newSheet.id}`
      );
    } catch (error) {
      console.error("Erreur lors de la création de la feuille :", error);
      setMessage("Impossible d'enregistrer la feuille de marque.");
    }
  }

  if (!isLoaded) {
    return (
      <main className="mx-auto max-w-4xl p-6">
        Chargement...
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <div>
        <Link
          href="/"
          className="text-sm text-blue-700 hover:underline"
        >
          ← Retour au tableau de bord
        </Link>

        <h1 className="mt-4 text-2xl font-bold text-gray-900">
          Entraînement
        </h1>

        <p className="mt-2 text-sm text-gray-600">
          Retrouvez vos feuilles de marque ou créez-en une nouvelle.
        </p>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              Feuilles de marque existantes
            </h2>
            <p className="mt-1 text-sm text-gray-500">
              {trainingScoreSheets.length} feuille(s) enregistrée(s).
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setShowNewSheetForm(true);
              setMessage("");
            }}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
          >
            + Nouvelle feuille
          </button>
        </div>

        {trainingScoreSheets.length === 0 ? (
          <div className="mt-5 rounded-lg bg-gray-50 p-5 text-center">
            <p className="text-sm text-gray-600">
              Aucune feuille de marque n'a encore été créée pour un entraînement.
            </p>
            <button
              type="button"
              onClick={() => setShowNewSheetForm(true)}
              className="mt-3 font-medium text-blue-700 hover:underline"
            >
              Créer la première feuille
            </button>
          </div>
        ) : (
          <div className="mt-5 space-y-3">
            {trainingScoreSheets.map((sheet) => {
              const isTemporary = !sheet.archerProfileId;

              return (
                <button
                  key={sheet.id}
                  type="button"
                  onClick={() => openScoreSheet(sheet)}
                  className="flex w-full flex-col gap-3 rounded-lg border border-gray-200 p-4 text-left transition hover:border-blue-400 hover:bg-blue-50 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-900">
                      {getArcherName(sheet)}
                    </p>

                    <p className="mt-1 text-sm text-gray-600">
                      {getActivityTitle(sheet.activityId)}
                      {" · "}
                      {getCourseName(sheet.courseId)}
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      Créée le{" "}
                      {new Date(sheet.createdAt).toLocaleDateString("fr-FR")}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isTemporary && (
                      <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800">
                        Temporaire
                      </span>
                    )}

                    <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-medium text-gray-700">
                      {statusLabels[sheet.status] || sheet.status}
                    </span>

                    <span className="text-sm font-medium text-blue-700">
                      Ouvrir →
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {showNewSheetForm && (
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-gray-900">
              Créer une nouvelle feuille
            </h2>

            <button
              type="button"
              onClick={() => {
                setShowNewSheetForm(false);
                setMessage("");
              }}
              className="text-sm text-gray-600 hover:text-gray-900"
            >
              Fermer
            </button>
          </div>

          <form
            onSubmit={handleSubmit}
            className="space-y-6 rounded-xl border border-gray-200 bg-white p-5 shadow-sm"
          >
            <section>
              <h3 className="mb-3 text-lg font-semibold text-gray-900">
                1. Entraînement et parcours
              </h3>

              <label className="block text-sm font-medium text-gray-700">
                Entraînement
                <select
                  value={activityId}
                  onChange={(event) => handleActivityChange(event.target.value)}
                  className={inputClass}
                  required
                >
                  <option value="">Sélectionner un entraînement</option>
                  {activities.map((activity) => (
                    <option key={activity.id} value={activity.id}>
                      {activity.title}
                    </option>
                  ))}
                </select>
              </label>

              {activities.length === 0 && (
                <p className="mt-2 text-sm text-amber-700">
                  Aucun entraînement n'est actuellement enregistré.
                  <Link
                    href="/activites/nouvelle"
                    className="ml-1 font-medium underline"
                  >
                    Créer un entraînement
                  </Link>
                </p>
              )}

              {activityId && (
                <label className="mt-4 block text-sm font-medium text-gray-700">
                  Parcours
                  <select
                    value={courseId}
                    onChange={(event) => setCourseId(event.target.value)}
                    className={inputClass}
                    required
                  >
                    <option value="">Sélectionner un parcours</option>
                    {availableCourses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}

              {activityId && availableCourses.length === 0 && (
                <p className="mt-2 text-sm text-amber-700">
                  Aucun parcours n'est défini pour cet entraînement.
                  Vous devez d'abord créer un parcours.
                </p>
              )}
            </section>

            <div className="border-t border-gray-200" />

            <section>
              <h3 className="mb-3 text-lg font-semibold text-gray-900">
                2. Archer concerné
              </h3>

              <div className="space-y-3">
                <label className="flex items-start gap-3 rounded-lg border border-gray-200 p-3">
                  <input
                    type="radio"
                    name="archerChoice"
                    value="existing"
                    checked={archerChoice === "existing"}
                    onChange={() => {
                      setArcherChoice("existing");
                      setMessage("");
                    }}
                    className="mt-1"
                  />
                  <span>
                    <span className="block font-medium text-gray-900">
                      Archer enregistré dans la base
                    </span>
                    <span className="mt-1 block text-sm text-gray-500">
                      La feuille sera associée à son profil.
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-3 rounded-lg border border-gray-200 p-3">
                  <input
                    type="radio"
                    name="archerChoice"
                    value="visitor"
                    checked={archerChoice === "visitor"}
                    onChange={() => {
                      setArcherChoice("visitor");
                      setArcherProfileId("");
                      setMessage("");
                    }}
                    className="mt-1"
                  />
                  <span>
                    <span className="block font-medium text-gray-900">
                      Visiteur non enregistré
                    </span>
                    <span className="mt-1 block text-sm text-gray-500">
                      La feuille sera temporaire, sans création de profil.
                    </span>
                  </span>
                </label>
              </div>

              {archerChoice === "existing" && (
                <div className="mt-4 space-y-3">
                  <label className="block text-sm font-medium text-gray-700">
                    Rechercher un archer
                    <input
                      type="search"
                      value={archerSearch}
                      onChange={(event) => setArcherSearch(event.target.value)}
                      placeholder="Prénom ou nom"
                      className={inputClass}
                    />
                  </label>

                  <label className="block text-sm font-medium text-gray-700">
                    Archer
                    <select
                      value={archerProfileId}
                      onChange={(event) => setArcherProfileId(event.target.value)}
                      className={inputClass}
                      required
                    >
                      <option value="">Sélectionner un archer</option>
                      {filteredArchers.map((archer) => (
                        <option key={archer.id} value={archer.id}>
                          {archer.firstName} {archer.lastName}
                          {archer.recordStatus === "provisional"
                            ? " (profil provisoire)"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </label>

                  {selectedArcher && (
                    <div className="rounded-lg bg-blue-50 p-3 text-sm text-blue-900">
                      La feuille sera associée à{" "}
                      <strong>
                        {selectedArcher.firstName} {selectedArcher.lastName}
                      </strong>
                      .
                    </div>
                  )}

                  {archers.length === 0 && (
                    <p className="text-sm text-gray-500">
                      Aucun archer n'est enregistré dans la base.
                      Vous pouvez choisir l'option visiteur.
                    </p>
                  )}
                </div>
              )}

              {archerChoice === "visitor" && (
                <div className="mt-4 space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block text-sm font-medium text-gray-700">
                      Prénom
                      <input
                        type="text"
                        value={visitorFirstName}
                        onChange={(event) =>
                          setVisitorFirstName(event.target.value)
                        }
                        className={inputClass}
                        required
                      />
                    </label>

                    <label className="block text-sm font-medium text-gray-700">
                      Nom
                      <input
                        type="text"
                        value={visitorLastName}
                        onChange={(event) =>
                          setVisitorLastName(event.target.value)
                        }
                        className={inputClass}
                        required
                      />
                    </label>
                  </div>

                  <label className="block text-sm font-medium text-gray-700">
                    Date de naissance (facultative)
                    <input
                      type="date"
                      value={visitorBirthDate}
                      onChange={(event) =>
                        setVisitorBirthDate(event.target.value)
                      }
                      className={inputClass}
                    />
                  </label>

                  <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
                    Cette feuille sera temporaire. Aucun profil d'archer,
                    aucune adhésion et aucune licence ne seront créés.
                  </p>
                </div>
              )}
            </section>

            {message && (
              <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                {message}
              </p>
            )}

            <div className="flex flex-wrap justify-end gap-3 border-t border-gray-200 pt-4">
              <button
                type="button"
                onClick={() => setShowNewSheetForm(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Annuler
              </button>

              <button
                type="submit"
                disabled={
                  activities.length === 0 ||
                  !activityId ||
                  !courseId ||
                  availableCourses.length === 0
                }
                className="rounded-lg bg-blue-700 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Créer la feuille de marque
              </button>
            </div>
          </form>
        </section>
      )}
    </main>
  );
}
