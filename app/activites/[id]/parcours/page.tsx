
"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type ActivityCourse = {
  id: string;
  activityId: string;
  name: string;
  description?: string;
  order: number;
  targetCount?: number;
  createdAt: string;
  updatedAt?: string;
};

type CompositeTargetType = "herd" | "field" | "hunter" | "other";

type ActivityTarget = {
  id: string;
  activityId: string;
  number: string;
  targetTypeId: string;
  courseId: string;
  isComposite?: boolean;
  compositeType?: CompositeTargetType;
  componentCount?: number;
  createdAt: string;
  updatedAt?: string;
};

type TargetType = {
  id: string;
  name: string;
  description?: string;
};

type Activity = {
  id: string;
  title: string;
  type: string;
};

const COURSES_KEY = "archery-manager-activity-courses";
const TARGETS_KEY = "archery-manager-activity-targets";
const TARGET_TYPES_KEY = "archery-manager-target-types";

const compositeLabels: Record<CompositeTargetType, string> = {
  herd: "Troupeau 3D",
  field: "Field",
  hunter: "Hunter",
  other: "Autre",
};

export default function ActivityCoursesPage() {
  const params = useParams<{ id: string }>();
  const activityId = params.id;

  const [activity, setActivity] = useState<Activity | null>(null);
  const [courses, setCourses] = useState<ActivityCourse[]>([]);
  const [targets, setTargets] = useState<ActivityTarget[]>([]);
  const [targetTypes, setTargetTypes] = useState<TargetType[]>([]);
  const [isLoaded, setIsLoaded] = useState(false);

  const [courseName, setCourseName] = useState("");
  const [courseDescription, setCourseDescription] = useState("");
  const [courseTargetCount, setCourseTargetCount] = useState("");

  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [targetNumber, setTargetNumber] = useState("");
  const [targetTypeId, setTargetTypeId] = useState("");
  const [newTargetTypeName, setNewTargetTypeName] = useState("");
  const [isComposite, setIsComposite] = useState(false);
  const [compositeType, setCompositeType] =
    useState<CompositeTargetType>("herd");
  const [componentCount, setComponentCount] = useState("2");

  const [showCourseForm, setShowCourseForm] = useState(false);
  const [showTargetForm, setShowTargetForm] = useState(false);
  const [showTargetTypeForm, setShowTargetTypeForm] = useState(false);

  useEffect(() => {
    const savedActivities = JSON.parse(
      localStorage.getItem("archery-manager-activities") || "[]"
    ) as Activity[];

    const currentActivity =
      savedActivities.find((item) => item.id === activityId) || null;

    const savedCourses = JSON.parse(
      localStorage.getItem(COURSES_KEY) || "[]"
    ) as ActivityCourse[];

    const savedTargets = JSON.parse(
      localStorage.getItem(TARGETS_KEY) || "[]"
    ) as ActivityTarget[];

    const savedTargetTypes = JSON.parse(
      localStorage.getItem(TARGET_TYPES_KEY) || "[]"
    ) as TargetType[];

    const activityCourses = savedCourses
      .filter((course) => course.activityId === activityId)
      .sort((a, b) => a.order - b.order);

    const activityTargets = savedTargets.filter(
      (target) => target.activityId === activityId
    );

    setActivity(currentActivity);
    setCourses(activityCourses);
    setTargets(activityTargets);
    setTargetTypes(savedTargetTypes);

    if (activityCourses.length > 0) {
      setSelectedCourseId(activityCourses[0].id);
    }

    if (savedTargetTypes.length > 0) {
      setTargetTypeId(savedTargetTypes[0].id);
    }

    setIsLoaded(true);
  }, [activityId]);

  const selectedCourse = useMemo(
    () => courses.find((course) => course.id === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

  function saveCourses(updatedCourses: ActivityCourse[]) {
    const allCourses = JSON.parse(
      localStorage.getItem(COURSES_KEY) || "[]"
    ) as ActivityCourse[];

    const otherActivitiesCourses = allCourses.filter(
      (course) => course.activityId !== activityId
    );

    localStorage.setItem(
      COURSES_KEY,
      JSON.stringify([...otherActivitiesCourses, ...updatedCourses])
    );

    setCourses(
      updatedCourses.sort((a, b) => a.order - b.order)
    );
  }

  function saveTargets(updatedTargets: ActivityTarget[]) {
    const allTargets = JSON.parse(
      localStorage.getItem(TARGETS_KEY) || "[]"
    ) as ActivityTarget[];

    const otherActivitiesTargets = allTargets.filter(
      (target) => target.activityId !== activityId
    );

    localStorage.setItem(
      TARGETS_KEY,
      JSON.stringify([...otherActivitiesTargets, ...updatedTargets])
    );

    setTargets(updatedTargets);
  }

  function handleCreateCourse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!courseName.trim()) {
      return;
    }

    const newCourse: ActivityCourse = {
      id: crypto.randomUUID(),
      activityId,
      name: courseName.trim(),
      description: courseDescription.trim() || undefined,
      order: courses.length + 1,
      targetCount: courseTargetCount
        ? Number(courseTargetCount)
        : undefined,
      createdAt: new Date().toISOString(),
    };

    const updatedCourses = [...courses, newCourse];
    saveCourses(updatedCourses);
    setSelectedCourseId(newCourse.id);

    setCourseName("");
    setCourseDescription("");
    setCourseTargetCount("");
    setShowCourseForm(false);
  }

  function handleCreateTargetType(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    const name = newTargetTypeName.trim();

    if (!name) {
      return;
    }

    const newTargetType: TargetType = {
      id: crypto.randomUUID(),
      name,
    };

    const updatedTypes = [...targetTypes, newTargetType];

    localStorage.setItem(
      TARGET_TYPES_KEY,
      JSON.stringify(updatedTypes)
    );

    setTargetTypes(updatedTypes);
    setTargetTypeId(newTargetType.id);
    setNewTargetTypeName("");
    setShowTargetTypeForm(false);
  }

  function handleCreateTarget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!selectedCourseId || !targetNumber.trim() || !targetTypeId) {
      return;
    }

    const count = Number(componentCount);

    if (isComposite && (!Number.isInteger(count) || count < 2)) {
      return;
    }

    const newTarget: ActivityTarget = {
      id: crypto.randomUUID(),
      activityId,
      courseId: selectedCourseId,
      number: targetNumber.trim(),
      targetTypeId,
      isComposite,
      compositeType: isComposite ? compositeType : undefined,
      componentCount: isComposite ? count : undefined,
      createdAt: new Date().toISOString(),
    };

    saveTargets([...targets, newTarget]);

    setTargetNumber("");
    setIsComposite(false);
    setCompositeType("herd");
    setComponentCount("2");
    setShowTargetForm(false);
  }

  function handleDeleteCourse(courseId: string) {
    const courseTargets = targets.filter(
      (target) => target.courseId === courseId
    );

    if (
      !window.confirm(
        courseTargets.length > 0
          ? "Ce parcours contient des cibles. Supprimer le parcours supprimera également ces cibles. Continuer ?"
          : "Supprimer ce parcours ?"
      )
    ) {
      return;
    }

    const updatedCourses = courses
      .filter((course) => course.id !== courseId)
      .map((course, index) => ({ ...course, order: index + 1 }));

    const updatedTargets = targets.filter(
      (target) => target.courseId !== courseId
    );

    saveCourses(updatedCourses);
    saveTargets(updatedTargets);

    if (selectedCourseId === courseId) {
      setSelectedCourseId(updatedCourses[0]?.id || "");
    }
  }

  function handleDeleteTarget(targetId: string) {
    if (!window.confirm("Supprimer cette cible ?")) {
      return;
    }

    saveTargets(targets.filter((target) => target.id !== targetId));
  }

  function getTargetTypeName(id: string) {
    return targetTypes.find((type) => type.id === id)?.name || "Type inconnu";
  }

  const courseTargets = selectedCourse
    ? targets
        .filter((target) => target.courseId === selectedCourse.id)
        .sort((a, b) =>
          a.number.localeCompare(b.number, undefined, { numeric: true })
        )
    : [];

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
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div>
        <Link
          href={`/activites/${activityId}`}
          className="text-sm text-blue-700 hover:underline"
        >
          ← Retour à l’activité
        </Link>

        <h1 className="mt-3 text-2xl font-bold text-gray-900">
          Parcours et cibles
        </h1>

        <p className="mt-1 text-gray-600">{activity.title}</p>
      </div>

      <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">
              Parcours de l’activité
            </h2>
            <p className="mt-1 text-sm text-gray-600">
              Une activité peut comporter un ou plusieurs parcours.
            </p>
          </div>

          <button
            type="button"
            onClick={() => setShowCourseForm(!showCourseForm)}
            className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
          >
            {showCourseForm ? "Fermer" : "Ajouter un parcours"}
          </button>
        </div>

        {showCourseForm && (
          <form
            onSubmit={handleCreateCourse}
            className="mt-5 space-y-4 rounded-lg bg-gray-50 p-4"
          >
            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Nom du parcours *
              </label>
              <input
                required
                value={courseName}
                onChange={(event) => setCourseName(event.target.value)}
                placeholder="Ex. Parcours 1"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Description
              </label>
              <textarea
                value={courseDescription}
                onChange={(event) =>
                  setCourseDescription(event.target.value)
                }
                rows={2}
                placeholder="Description ou particularités du parcours"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-gray-700">
                Nombre prévisionnel de cibles
              </label>
              <input
                type="number"
                min="1"
                value={courseTargetCount}
                onChange={(event) =>
                  setCourseTargetCount(event.target.value)
                }
                placeholder="Facultatif"
                className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
              />
            </div>

            <div className="flex gap-2">
              <button
                type="submit"
                className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
              >
                Enregistrer le parcours
              </button>
              <button
                type="button"
                onClick={() => setShowCourseForm(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm"
              >
                Annuler
              </button>
            </div>
          </form>
        )}

        {courses.length === 0 ? (
          <p className="mt-5 rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
            Aucun parcours n’a encore été créé pour cette activité.
          </p>
        ) : (
          <div className="mt-5 space-y-2">
            {courses.map((course) => {
              const numberOfTargets = targets.filter(
                (target) => target.courseId === course.id
              ).length;

              return (
                <div
                  key={course.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 ${
                    selectedCourseId === course.id
                      ? "border-blue-500 bg-blue-50"
                      : "border-gray-200"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedCourseId(course.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="font-medium text-gray-900">
                      {course.order}. {course.name}
                    </span>
                    <span className="mt-1 block text-sm text-gray-600">
                      {numberOfTargets} cible(s)
                      {course.targetCount
                        ? ` / ${course.targetCount} prévue(s)`
                        : ""}
                    </span>
                    {course.description && (
                      <span className="mt-1 block text-sm text-gray-500">
                        {course.description}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleDeleteCourse(course.id)}
                    className="text-sm text-red-700 hover:underline"
                  >
                    Supprimer
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {selectedCourse && (
        <section className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-gray-900">
                Cibles du parcours : {selectedCourse.name}
              </h2>
              <p className="mt-1 text-sm text-gray-600">
                Chaque cible possède un numéro et un type. Elle peut aussi être
                composée de plusieurs éléments physiques.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowTargetForm(!showTargetForm)}
              className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              {showTargetForm ? "Fermer" : "Ajouter une cible"}
            </button>
          </div>

          {showTargetForm && (
            <form
              onSubmit={handleCreateTarget}
              className="mt-5 space-y-4 rounded-lg bg-gray-50 p-4"
            >
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Numéro de la cible *
                </label>
                <input
                  required
                  value={targetNumber}
                  onChange={(event) => setTargetNumber(event.target.value)}
                  placeholder="Ex. 1, 2, 3..."
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Type de cible *
                </label>

                {targetTypes.length > 0 ? (
                  <select
                    required
                    value={targetTypeId}
                    onChange={(event) => setTargetTypeId(event.target.value)}
                    className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2"
                  >
                    <option value="">Choisir un type</option>
                    {targetTypes.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <p className="text-sm text-gray-600">
                    Aucun type de cible n’est encore défini.
                  </p>
                )}

                <button
                  type="button"
                  onClick={() => setShowTargetTypeForm(!showTargetTypeForm)}
                  className="mt-2 text-sm text-blue-700 hover:underline"
                >
                  {showTargetTypeForm
                    ? "Fermer"
                    : "Créer un nouveau type de cible"}
                </button>
              </div>

              {showTargetTypeForm && (
                <div className="rounded-lg border border-gray-200 bg-white p-3">
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Nom du type de cible
                  </label>
                  <div className="flex flex-wrap gap-2">
                    <input
                      value={newTargetTypeName}
                      onChange={(event) =>
                        setNewTargetTypeName(event.target.value)
                      }
                      placeholder="Ex. Cible 3D"
                      className="min-w-0 flex-1 rounded-lg border border-gray-300 px-3 py-2"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const name = newTargetTypeName.trim();
                        if (!name) return;

                        const newType = {
                          id: crypto.randomUUID(),
                          name,
                        };

                        const updatedTypes = [...targetTypes, newType];
                        localStorage.setItem(
                          TARGET_TYPES_KEY,
                          JSON.stringify(updatedTypes)
                        );
                        setTargetTypes(updatedTypes);
                        setTargetTypeId(newType.id);
                        setNewTargetTypeName("");
                        setShowTargetTypeForm(false);
                      }}
                      className="rounded-lg bg-gray-800 px-3 py-2 text-sm text-white hover:bg-gray-900"
                    >
                      Ajouter le type
                    </button>
                  </div>
                </div>
              )}

              <div className="rounded-lg border border-gray-200 bg-white p-3">
                <label className="flex items-center gap-2 text-sm font-medium text-gray-800">
                  <input
                    type="checkbox"
                    checked={isComposite}
                    onChange={(event) => setIsComposite(event.target.checked)}
                    className="h-4 w-4"
                  />
                  Cette cible est composée de plusieurs éléments physiques
                </label>

                {isComposite && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-sm text-gray-700">
                        Type de composition
                      </label>
                      <select
                        value={compositeType}
                        onChange={(event) =>
                          setCompositeType(
                            event.target.value as CompositeTargetType
                          )
                        }
                        className="w-full rounded-lg border border-gray-300 px-3 py-2"
                      >
                        <option value="herd">Troupeau 3D</option>
                        <option value="field">Field</option>
                        <option value="hunter">Hunter</option>
                        <option value="other">Autre</option>
                      </select>
                    </div>

                    <div>
                      <label className="mb-1 block text-sm text-gray-700">
                        Nombre d’éléments physiques
                      </label>
                      <input
                        type="number"
                        min="2"
                        step="1"
                        required={isComposite}
                        value={componentCount}
                        onChange={(event) =>
                          setComponentCount(event.target.value)
                        }
                        className="w-full rounded-lg border border-gray-300 px-3 py-2"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  disabled={!targetTypes.some((type) => type.id === targetTypeId)}
                  className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Enregistrer la cible
                </button>
                <button
                  type="button"
                  onClick={() => setShowTargetForm(false)}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm"
                >
                  Annuler
                </button>
              </div>
            </form>
          )}

          {courseTargets.length === 0 ? (
            <p className="mt-5 rounded-lg bg-gray-50 p-4 text-sm text-gray-600">
              Aucune cible n’a encore été ajoutée à ce parcours.
            </p>
          ) : (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-gray-600">
                    <th className="px-3 py-2">Numéro</th>
                    <th className="px-3 py-2">Type de cible</th>
                    <th className="px-3 py-2">Composition</th>
                    <th className="px-3 py-2">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {courseTargets.map((target) => (
                    <tr key={target.id} className="border-b border-gray-100">
                      <td className="px-3 py-3 font-medium text-gray-900">
                        {target.number}
                      </td>
                      <td className="px-3 py-3 text-gray-700">
                        {getTargetTypeName(target.targetTypeId)}
                      </td>
                      <td className="px-3 py-3 text-gray-700">
                        {target.isComposite
                          ? `${compositeLabels[target.compositeType || "other"]} — ${target.componentCount} éléments`
                          : "Cible simple"}
                      </td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => handleDeleteTarget(target.id)}
                          className="text-red-700 hover:underline"
                        >
                          Supprimer
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      <p className="text-xs text-gray-500">
        Les parcours et les cibles sont actuellement enregistrés dans le
        stockage local de ce navigateur. La synchronisation avec une base de
        données sera réalisée ultérieurement.
      </p>
    </main>
  );
}
