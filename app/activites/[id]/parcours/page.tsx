
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";

type CompositeTargetType = "herd" | "field" | "hunter" | "other";

type ActivityCourse = {
  id: string;
  activityId: string;
  name: string;
  description?: string;
  order: number;
  targetCount?: number;
  rulesetId?: string;
  rulesetVersion?: string;
  rulesetSnapshotId?: string;
  createdAt: string;
  updatedAt?: string;
};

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
  category?: "3d" | "paper" | "other";
  isActive?: boolean;
};

type Activity = {
  id: string;
  title: string;
  type: string;
};

type Ruleset = {
  id: string;
  name: string;
  type: "official" | "custom" | "hybrid";
  status: "draft" | "active" | "archived";
  federationId?: string;
  version: string;
  description?: string;
  sourceUrl?: string;
  sourceLanguage?: string;
  effectiveFrom?: string;
  effectiveTo?: string;
};

type RulesetCategory = {
  id: string;
  rulesetId: string;
  code: string;
  name: string;
  description?: string;
  criteria?: Record<string, unknown>;
  effectiveFrom?: string;
  effectiveTo?: string;
  isActive: boolean;
};

type TargetZone = {
  id: string;
  targetTypeId: string;
  code: string;
  name: string;
  description?: string;
  isSpot?: boolean;
  order: number;
};

type ScoringRule = {
  id: string;
  rulesetId: string;
  categoryId: string;
  targetTypeId: string;
  targetZoneId: string;
  points: number;
};

type ShootingFormat = {
  id: string;
  rulesetId: string;
  name: string;
  description?: string;
  arrowsPerTarget: number;
  arrowsMode: "fixed" | "up_to";
  stopAfterScoringHit: boolean;
  spotCountingEnabled: boolean;
  scoreOverrides?: Array<{
    shotNumber: number;
    targetZoneId: string;
    points: number;
  }>;
  isActive: boolean;
};

type ActivityRulesetSnapshot = {
  id: string;
  courseId: string;
  rulesetId: string;
  rulesetName: string;
  rulesetVersion: string;
  federationId?: string;
  capturedAt: string;
  createdAt: string;
  configuration: {
    scoringRules: Array<{
      categoryId: string;
      targetTypeId: string;
      targetZoneId?: string;
      result: "hit" | "miss";
      points: number;
    }>;
    targetZones: Array<{
      targetTypeId: string;
      code: string;
      name: string;
      order: number;
      isSpot?: boolean;
    }>;
    shootingFormats?: Array<{
      id: string;
      name: string;
      description?: string;
      arrowsPerTarget: number;
      arrowsMode: "fixed" | "up_to";
      stopAfterScoringHit: boolean;
      spotCountingEnabled: boolean;
      scoreOverrides?: Array<{
        shotNumber: number;
        targetZoneId: string;
        points: number;
      }>;
    }>;
    additionalRules?: Record<string, unknown>;
  };
};

const KEYS = {
  activities: "archery-manager-activities",
  courses: "archery-manager-activity-courses",
  targets: "archery-manager-activity-targets",
  targetTypes: "archery-manager-target-types",
  rulesets: "archery-manager-rulesets",
  categories: "archery-manager-ruleset-categories",
  zones: "archery-manager-target-zones",
  scoring: "archery-manager-scoring-rules",
  formats: "archery-manager-shooting-formats",
  snapshots: "archery-manager-activity-ruleset-snapshots",
};

const compositeLabels: Record<CompositeTargetType, string> = {
  herd: "Troupeau 3D",
  field: "Field",
  hunter: "Hunter",
  other: "Autre",
};

function read<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]") as T[];
  } catch {
    return [];
  }
}

function ActivityCoursesContent() {
  const params = useParams<{ id: string }>();
  const activityId = params.id;

  const [activity, setActivity] = useState<Activity | null>(null);
  const [courses, setCourses] = useState<ActivityCourse[]>([]);
  const [targets, setTargets] = useState<ActivityTarget[]>([]);
  const [targetTypes, setTargetTypes] = useState<TargetType[]>([]);
  const [rulesets, setRulesets] = useState<Ruleset[]>([]);
  const [categories, setCategories] = useState<RulesetCategory[]>([]);
  const [zones, setZones] = useState<TargetZone[]>([]);
  const [scoring, setScoring] = useState<ScoringRule[]>([]);
  const [formats, setFormats] = useState<ShootingFormat[]>([]);
  const [snapshots, setSnapshots] = useState<ActivityRulesetSnapshot[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState("");
  const [rulesetSelections, setRulesetSelections] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(false);

  const [courseName, setCourseName] = useState("");
  const [courseDescription, setCourseDescription] = useState("");
  const [targetCount, setTargetCount] = useState("");
  const [targetNumber, setTargetNumber] = useState("");
  const [targetTypeId, setTargetTypeId] = useState("");
  const [newTargetTypeName, setNewTargetTypeName] = useState("");
  const [isComposite, setIsComposite] = useState(false);
  const [compositeType, setCompositeType] = useState<CompositeTargetType>("herd");
  const [componentCount, setComponentCount] = useState("2");

  const [editingCourseId, setEditingCourseId] = useState("");
  const [editingCourseName, setEditingCourseName] = useState("");
  const [editingCourseDescription, setEditingCourseDescription] = useState("");
  const [editingTargetId, setEditingTargetId] = useState("");
  const [editingTargetNumber, setEditingTargetNumber] = useState("");
  const [editingTargetTypeId, setEditingTargetTypeId] = useState("");
  const [editingIsComposite, setEditingIsComposite] = useState(false);
  const [editingCompositeType, setEditingCompositeType] = useState<CompositeTargetType>("herd");
  const [editingComponentCount, setEditingComponentCount] = useState("2");

  useEffect(() => {
    const activities = read<Activity>(KEYS.activities);
    const allCourses = read<ActivityCourse>(KEYS.courses);
    const allTargets = read<ActivityTarget>(KEYS.targets);

    const activityCourses = allCourses
      .filter((item) => item.activityId === activityId)
      .sort((a, b) => a.order - b.order);

    setActivity(activities.find((item) => item.id === activityId) || null);
    setCourses(activityCourses);
    setTargets(allTargets.filter((item) => item.activityId === activityId));
    setTargetTypes(read<TargetType>(KEYS.targetTypes));
    setRulesets(read<Ruleset>(KEYS.rulesets));
    setCategories(read<RulesetCategory>(KEYS.categories));
    setZones(read<TargetZone>(KEYS.zones));
    setScoring(read<ScoringRule>(KEYS.scoring));
    setFormats(read<ShootingFormat>(KEYS.formats));

    const allSnapshots = read<ActivityRulesetSnapshot>(KEYS.snapshots);
    setSnapshots(allSnapshots.filter((item) => activityCourses.some((course) => course.id === item.courseId)));

    const selections: Record<string, string> = {};
    activityCourses.forEach((item) => {
      selections[item.id] = item.rulesetId || "";
    });
    setRulesetSelections(selections);
    setSelectedCourseId(activityCourses[0]?.id || "");
    setTargetTypeId(read<TargetType>(KEYS.targetTypes)[0]?.id || "");
    setLoaded(true);
  }, [activityId]);

  const selectedCourse = useMemo(
    () => courses.find((item) => item.id === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

  function saveCourses(value: ActivityCourse[]) {
    const all = read<ActivityCourse>(KEYS.courses);
    const others = all.filter((item) => item.activityId !== activityId);
    const sorted = [...value].sort((a, b) => a.order - b.order);
    localStorage.setItem(KEYS.courses, JSON.stringify([...others, ...sorted]));
    setCourses(sorted);
  }

  function saveTargets(value: ActivityTarget[]) {
    const all = read<ActivityTarget>(KEYS.targets);
    const others = all.filter((item) => item.activityId !== activityId);
    localStorage.setItem(KEYS.targets, JSON.stringify([...others, ...value]));
    setTargets(value);
  }

  function saveSnapshots(value: ActivityRulesetSnapshot[]) {
    const all = read<ActivityRulesetSnapshot>(KEYS.snapshots);
    const courseIds = courses.map((item) => item.id);
    const others = all.filter((item) => !courseIds.includes(item.courseId));
    localStorage.setItem(KEYS.snapshots, JSON.stringify([...others, ...value]));
    setSnapshots(value);
  }

  function getSnapshot(course: ActivityCourse) {
    return snapshots.find((item) => item.id === course.rulesetSnapshotId);
  }

  function associateRuleset(course: ActivityCourse) {
    const selectedId = rulesetSelections[course.id];
    const ruleset = rulesets.find((item) => item.id === selectedId);

    if (!ruleset || ruleset.status !== "active") {
      window.alert("Sélectionnez un règlement actif.");
      return;
    }

    const activeCategories = categories.filter(
      (item) => item.rulesetId === ruleset.id && item.isActive
    );
    const rulesetScoring = scoring.filter((item) => item.rulesetId === ruleset.id);
    const targetTypeIds = Array.from(new Set(rulesetScoring.map((item) => item.targetTypeId)));
    const relevantZones = zones
      .filter((item) => targetTypeIds.includes(item.targetTypeId))
      .sort((a, b) => a.order - b.order);

    if (!activeCategories.length || !rulesetScoring.length) {
      window.alert("Ajoutez au moins une catégorie active et un barème avant d'associer ce règlement.");
      return;
    }

    const invalid = rulesetScoring.some(
      (rule) =>
        !activeCategories.some((category) => category.id === rule.categoryId) ||
        !relevantZones.some((zone) => zone.id === rule.targetZoneId)
    );

    if (invalid) {
      window.alert("Le barème contient une catégorie ou une zone absente.");
      return;
    }

    if (!window.confirm("Créer un nouvel instantané historique pour ce parcours ?")) return;

    const now = new Date().toISOString();
    const snapshot: ActivityRulesetSnapshot = {
      id: crypto.randomUUID(),
      courseId: course.id,
      rulesetId: ruleset.id,
      rulesetName: ruleset.name,
      rulesetVersion: ruleset.version,
      federationId: ruleset.federationId,
      capturedAt: now,
      createdAt: now,
      configuration: {
        scoringRules: rulesetScoring.map((item) => ({
          categoryId: item.categoryId,
          targetTypeId: item.targetTypeId,
          targetZoneId: item.targetZoneId,
          result: "hit",
          points: item.points,
        })),
        targetZones: relevantZones.map((item) => ({
          targetTypeId: item.targetTypeId,
          code: item.code,
          name: item.name,
          order: item.order,
          isSpot: item.isSpot,
        })),
        shootingFormats: formats
          .filter((item) => item.rulesetId === ruleset.id && item.isActive)
          .map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            arrowsPerTarget: item.arrowsPerTarget,
            arrowsMode: item.arrowsMode,
            stopAfterScoringHit: item.stopAfterScoringHit,
            spotCountingEnabled: item.spotCountingEnabled,
            scoreOverrides: item.scoreOverrides || [],
          })),
        additionalRules: {
          categories: activeCategories.map((item) => ({
            id: item.id,
            code: item.code,
            name: item.name,
            description: item.description,
            criteria: item.criteria,
          })),
          rulesetType: ruleset.type,
          rulesetDescription: ruleset.description,
          sourceUrl: ruleset.sourceUrl,
          sourceLanguage: ruleset.sourceLanguage,
          effectiveFrom: ruleset.effectiveFrom,
          effectiveTo: ruleset.effectiveTo,
        },
      },
    };

    const updatedSnapshots = [...snapshots, snapshot];
    saveSnapshots(updatedSnapshots);

    saveCourses(
      courses.map((item) =>
        item.id === course.id
          ? {
              ...item,
              rulesetId: ruleset.id,
              rulesetVersion: ruleset.version,
              rulesetSnapshotId: snapshot.id,
              updatedAt: now,
            }
          : item
      )
    );

    window.alert("Instantané historique créé et associé au parcours.");
  }

  function createCourse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!courseName.trim()) return;

    const count = targetCount ? Number(targetCount) : undefined;
    if (count !== undefined && (!Number.isInteger(count) || count < 1)) return;

    const now = new Date().toISOString();
    const item: ActivityCourse = {
      id: crypto.randomUUID(),
      activityId,
      name: courseName.trim(),
      description: courseDescription.trim() || undefined,
      order: courses.length + 1,
      targetCount: count,
      createdAt: now,
    };

    saveCourses([...courses, item]);
    setSelectedCourseId(item.id);
    setCourseName("");
    setCourseDescription("");
    setTargetCount("");
  }

  function updateCourse(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingCourseId || !editingCourseName.trim()) return;

    saveCourses(
      courses.map((item) =>
        item.id === editingCourseId
          ? {
              ...item,
              name: editingCourseName.trim(),
              description: editingCourseDescription.trim() || undefined,
              updatedAt: new Date().toISOString(),
            }
          : item
      )
    );
    setEditingCourseId("");
  }

  function deleteCourse(id: string) {
    if (!window.confirm("Supprimer ce parcours et ses cibles ? Les instantanés historiques seront conservés.")) return;

    const updatedCourses = courses
      .filter((item) => item.id !== id)
      .map((item, index) => ({ ...item, order: index + 1 }));

    saveCourses(updatedCourses);
    saveTargets(targets.filter((item) => item.courseId !== id));

    if (selectedCourseId === id) setSelectedCourseId(updatedCourses[0]?.id || "");
  }

  function createTargetType() {
    if (!newTargetTypeName.trim()) return;
    const updated = [
      ...targetTypes,
      {
        id: crypto.randomUUID(),
        name: newTargetTypeName.trim(),
        category: "other" as const,
        isActive: true,
      },
    ];
    localStorage.setItem(KEYS.targetTypes, JSON.stringify(updated));
    setTargetTypes(updated);
    setTargetTypeId(updated[updated.length - 1].id);
    setNewTargetTypeName("");
  }

  function createTarget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedCourseId || !targetNumber.trim() || !targetTypeId) return;

    const count = Number(componentCount);
    if (isComposite && (!Number.isInteger(count) || count < 2)) return;

    const item: ActivityTarget = {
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

    saveTargets([...targets, item]);
    setTargetNumber("");
    setIsComposite(false);
    setComponentCount("2");
  }

  function startEditTarget(item: ActivityTarget) {
    setEditingTargetId(item.id);
    setEditingTargetNumber(item.number);
    setEditingTargetTypeId(item.targetTypeId);
    setEditingIsComposite(Boolean(item.isComposite));
    setEditingCompositeType(item.compositeType || "herd");
    setEditingComponentCount(String(item.componentCount || 2));
  }

  function updateTarget(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingTargetId || !editingTargetNumber.trim() || !editingTargetTypeId) return;

    const count = Number(editingComponentCount);
    if (editingIsComposite && (!Number.isInteger(count) || count < 2)) return;

    saveTargets(
      targets.map((item) =>
        item.id === editingTargetId
          ? {
              ...item,
              number: editingTargetNumber.trim(),
              targetTypeId: editingTargetTypeId,
              isComposite: editingIsComposite,
              compositeType: editingIsComposite ? editingCompositeType : undefined,
              componentCount: editingIsComposite ? count : undefined,
              updatedAt: new Date().toISOString(),
            }
          : item
      )
    );
    setEditingTargetId("");
  }

  function deleteTarget(id: string) {
    if (!window.confirm("Supprimer cette cible ?")) return;
    saveTargets(targets.filter((item) => item.id !== id));
  }

  const courseTargets = selectedCourse
    ? targets
        .filter((item) => item.courseId === selectedCourse.id)
        .sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true }))
    : [];

  if (!loaded) return <main className="p-6">Chargement...</main>;

  if (!activity) {
    return (
      <main className="p-6">
        <p>Activité introuvable.</p>
        <Link href="/activites" className="text-blue-700">Retour aux activités</Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-6">
      <div>
        <Link href={`/activites/${activityId}`} className="text-sm text-blue-700">
          ← Retour à l’activité
        </Link>
        <h1 className="mt-3 text-2xl font-bold">Parcours et cibles</h1>
        <p className="text-gray-600">{activity.title}</p>
      </div>

      <section className="space-y-4 rounded-xl border bg-white p-5">
        <h2 className="text-lg font-semibold">Parcours de l’activité</h2>

        <form onSubmit={createCourse} className="grid gap-3 sm:grid-cols-2">
          <input required value={courseName} onChange={(e) => setCourseName(e.target.value)} placeholder="Nom du parcours" className="rounded-lg border p-2" />
          <input type="number" min="1" value={targetCount} onChange={(e) => setTargetCount(e.target.value)} placeholder="Nombre prévisionnel de cibles" className="rounded-lg border p-2" />
          <textarea value={courseDescription} onChange={(e) => setCourseDescription(e.target.value)} placeholder="Description" className="rounded-lg border p-2 sm:col-span-2" />
          <button className="rounded-lg bg-blue-700 px-4 py-2 text-white sm:col-span-2">Ajouter le parcours</button>
        </form>

        {courses.map((item) => {
          const snapshot = getSnapshot(item);
          return (
            <div key={item.id} className={`rounded-lg border p-3 ${selectedCourseId === item.id ? "border-blue-500 bg-blue-50" : ""}`}>
              {editingCourseId === item.id ? (
                <form onSubmit={updateCourse} className="space-y-2">
                  <input value={editingCourseName} onChange={(e) => setEditingCourseName(e.target.value)} className="w-full rounded border p-2" />
                  <input value={editingCourseDescription} onChange={(e) => setEditingCourseDescription(e.target.value)} className="w-full rounded border p-2" />
                  <button className="rounded bg-blue-700 px-3 py-2 text-white">Enregistrer</button>
                  <button type="button" onClick={() => setEditingCourseId("")} className="ml-2 border px-3 py-2">Annuler</button>
                </form>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button onClick={() => setSelectedCourseId(item.id)} className="text-left font-semibold">
                      {item.order}. {item.name} · {targets.filter((target) => target.courseId === item.id).length} cible(s)
                    </button>
                    <div className="flex gap-3 text-sm">
                      <button onClick={() => { setEditingCourseId(item.id); setEditingCourseName(item.name); setEditingCourseDescription(item.description || ""); }} className="text-blue-700">Modifier</button>
                      <button onClick={() => deleteCourse(item.id)} className="text-red-700">Supprimer</button>
                    </div>
                  </div>

                  <div className="mt-3 rounded-lg border bg-white p-3">
                    <h3 className="font-medium">Règlement sportif du parcours</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <select
                        value={rulesetSelections[item.id] || ""}
                        onChange={(e) => setRulesetSelections((old) => ({ ...old, [item.id]: e.target.value }))}
                        className="min-w-0 flex-1 rounded border p-2"
                      >
                        <option value="">Choisir un règlement actif</option>
                        {rulesets.filter((r) => r.status === "active" || r.id === item.rulesetId).map((r) => (
                          <option key={r.id} value={r.id}>{r.name} — v{r.version}</option>
                        ))}
                      </select>
                      <button
                        disabled={rulesets.find((r) => r.id === rulesetSelections[item.id])?.status !== "active"}
                        onClick={() => associateRuleset(item)}
                        className="rounded bg-blue-700 px-3 py-2 text-white disabled:opacity-40"
                      >
                        {snapshot ? "Créer un nouvel instantané" : "Associer"}
                      </button>
                    </div>
                    {snapshot && (
                      <p className="mt-2 text-sm text-green-800">
                        {snapshot.rulesetName} — v{snapshot.rulesetVersion} · {snapshot.configuration.scoringRules.length} règles · {snapshot.configuration.shootingFormats?.length || 0} format(s) de tir.
                      </p>
                    )}
                    {item.rulesetSnapshotId && !snapshot && (
                      <p className="mt-2 text-sm text-amber-700">Instantané historique introuvable.</p>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </section>

      {selectedCourse && (
        <section className="space-y-4 rounded-xl border bg-white p-5">
          <h2 className="text-lg font-semibold">Cibles du parcours : {selectedCourse.name}</h2>

          <form onSubmit={createTarget} className="space-y-3 rounded-lg bg-gray-50 p-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <input required value={targetNumber} onChange={(e) => setTargetNumber(e.target.value)} placeholder="Numéro de cible" className="rounded border p-2" />
              <select required value={targetTypeId} onChange={(e) => setTargetTypeId(e.target.value)} className="rounded border p-2">
                <option value="">Type de cible</option>
                {targetTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </div>

            <div className="flex flex-wrap gap-2">
              <input value={newTargetTypeName} onChange={(e) => setNewTargetTypeName(e.target.value)} placeholder="Nouveau type de cible" className="min-w-0 flex-1 rounded border p-2" />
              <button type="button" onClick={createTargetType} className="rounded border px-3 py-2">Créer le type</button>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isComposite} onChange={(e) => setIsComposite(e.target.checked)} />
              Cible composée de plusieurs éléments physiques
            </label>

            {isComposite && (
              <div className="grid gap-3 sm:grid-cols-2">
                <select value={compositeType} onChange={(e) => setCompositeType(e.target.value as CompositeTargetType)} className="rounded border p-2">
                  <option value="herd">Troupeau 3D</option>
                  <option value="field">Field</option>
                  <option value="hunter">Hunter</option>
                  <option value="other">Autre</option>
                </select>
                <input type="number" min="2" value={componentCount} onChange={(e) => setComponentCount(e.target.value)} className="rounded border p-2" />
              </div>
            )}

            <button className="rounded bg-blue-700 px-4 py-2 text-white">Ajouter la cible</button>
          </form>

          <div className="space-y-2">
            {courseTargets.map((item) => (
              <div key={item.id} className="rounded-lg border p-3">
                {editingTargetId === item.id ? (
                  <form onSubmit={updateTarget} className="space-y-2">
                    <input value={editingTargetNumber} onChange={(e) => setEditingTargetNumber(e.target.value)} className="w-full rounded border p-2" />
                    <select value={editingTargetTypeId} onChange={(e) => setEditingTargetTypeId(e.target.value)} className="w-full rounded border p-2">
                      {targetTypes.map((type) => <option key={type.id} value={type.id}>{type.name}</option>)}
                    </select>
                    <label className="flex gap-2 text-sm"><input type="checkbox" checked={editingIsComposite} onChange={(e) => setEditingIsComposite(e.target.checked)} />Cible composite</label>
                    {editingIsComposite && (
                      <>
                        <select value={editingCompositeType} onChange={(e) => setEditingCompositeType(e.target.value as CompositeTargetType)} className="w-full rounded border p-2">
                          <option value="herd">Troupeau 3D</option><option value="field">Field</option><option value="hunter">Hunter</option><option value="other">Autre</option>
                        </select>
                        <input type="number" min="2" value={editingComponentCount} onChange={(e) => setEditingComponentCount(e.target.value)} className="w-full rounded border p-2" />
                      </>
                    )}
                    <button className="rounded bg-blue-700 px-3 py-2 text-white">Enregistrer</button>
                    <button type="button" onClick={() => setEditingTargetId("")} className="ml-2 border px-3 py-2">Annuler</button>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold">Cible {item.number}</p>
                      <p className="text-sm text-gray-600">
                        {targetTypes.find((type) => type.id === item.targetTypeId)?.name || "Type inconnu"}
                        {item.isComposite ? ` · ${compositeLabels[item.compositeType || "other"]} · ${item.componentCount} éléments` : " · Cible simple"}
                      </p>
                    </div>
                    <div className="flex gap-3 text-sm">
                      <button onClick={() => startEditTarget(item)} className="text-blue-700">Modifier</button>
                      <button onClick={() => deleteTarget(item.id)} className="text-red-700">Supprimer</button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      <p className="text-xs text-gray-500">
        Les parcours, les cibles et les instantanés sont enregistrés dans le stockage local de ce navigateur.
      </p>
    </main>
  );
}

export default function ActivityCoursesPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-5xl p-6">
          <p className="text-gray-600">Chargement des parcours...</p>
        </main>
      }
    >
      <ActivityCoursesContent />
    </Suspense>
  );
}
