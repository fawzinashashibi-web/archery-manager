
"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Activity, ActivityCourse, ActivityParticipant, ActivityRulesetSnapshot, TargetType } from "@/lib/models";
import type { AvailableArcher } from "@/lib/data/activity-service";
import { getActivity, getActivityParticipants, listAvailableArchers } from "@/lib/data/activity-service";
import { getActivityCourseData } from "@/lib/data/course-service";
import { getRulesetData } from "@/lib/data/ruleset-service";

type ScoreTargetView = {
  id: string;
  activityId: string;
  courseId: string;
  number: string;
  targetTypeId: string;
  isComposite?: boolean;
  compositeType?: string;
  componentCount?: number;
};

type SnapshotScoringRule = {
  categoryId: string;
  targetTypeId: string;
  targetZoneId?: string;
  shotNumber?: number;
  result: "hit" | "miss";
  points: number;
};

type SnapshotTargetZone = {
  targetTypeId: string;
  code: string;
  name: string;
  order: number;
  isSpot?: boolean;
};

type ShootingFormatView = {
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
};

type RulesetSnapshotView = Omit<ActivityRulesetSnapshot, "configuration"> & { configuration: { scoringRules: SnapshotScoringRule[]; targetZones: SnapshotTargetZone[]; shootingFormats?: ShootingFormatView[]; additionalRules?: Record<string, unknown> } };

type ScoreSheetStatus =
  | "in_progress"
  | "completed"
  | "submitted"
  | "verified"
  | "validated"
  | "disputed"
  | "corrected";

type ScoreSheetArcherIdentity = {
  firstName: string;
  lastName: string;
  birthDate?: string;
};

type ScoreEntry = {
  id: string;
  targetId: string;
  componentIndex: number;
  shotNumber: number;
  result: "hit" | "miss";
  hitZoneId?: string;
  spot?: boolean;
  updatedAt: string;
};

type ScoreSheet = {
  id: string;
  activityId: string;
  courseId: string;
  archerProfileId?: string;
  archerIdentity?: ScoreSheetArcherIdentity;
  activityParticipantId?: string;
  pelotonId?: string;
  status: ScoreSheetStatus;
  rulesetSnapshotId?: string;
  courseSnapshotId?: string;
  recordedByPersonId?: string;
  createdAt: string;
  updatedAt?: string;
  submittedAt?: string;
  verifiedAt?: string;
  validatedAt?: string;
  shootingFormatId?: string;
  scoreEntries?: ScoreEntry[];
  scoringCategoryId?: string;
};

const KEYS = {
  scoreSheets: "archery-manager-score-sheets",
};

function read<T>(key: string): T[] {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]") as T[];
  } catch {
    return [];
  }
}

function formatDate(value?: string) {
  if (!value) return "Non renseignée";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString("fr-FR");
}

function statusLabel(status: ScoreSheetStatus) {
  const labels: Record<ScoreSheetStatus, string> = {
    in_progress: "En cours",
    completed: "Terminée",
    submitted: "Soumise",
    verified: "Vérifiée",
    validated: "Validée",
    disputed: "Contestée",
    corrected: "Corrigée",
  };
  return labels[status];
}

function IndividualScoreSheetContent() {
  const params = useParams<{ id: string; scoreSheetId: string }>();
  const activityId = params.id;
  const scoreSheetId = params.scoreSheetId;

  const [activity, setActivity] = useState<Activity | null>(null);
  const [course, setCourse] = useState<ActivityCourse | null>(null);
  const [sheet, setSheet] = useState<ScoreSheet | null>(null);
  const [archer, setArcher] = useState<AvailableArcher | null>(null);
  const [participant, setParticipant] = useState<ActivityParticipant | null>(null);
  const [targets, setTargets] = useState<ScoreTargetView[]>([]);
  const [targetTypes, setTargetTypes] = useState<TargetType[]>([]);
  const [snapshot, setSnapshot] = useState<RulesetSnapshotView | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [currentActivity, courseData, participants, archers, referenceData] = await Promise.all([
          getActivity(activityId), getActivityCourseData(activityId), getActivityParticipants(activityId), listAvailableArchers(), getRulesetData(),
        ]);
        const sheets = read<ScoreSheet>(KEYS.scoreSheets);
        const currentSheet = sheets.find((item) => item.id === scoreSheetId && item.activityId === activityId) || null;
        const currentCourse = currentSheet ? courseData.courses.find((item) => item.id === currentSheet.courseId) ?? null : null;
        const currentArcher = currentSheet?.archerProfileId ? archers.find((item) => item.id === currentSheet.archerProfileId) ?? null : null;
        const currentParticipant = currentSheet?.activityParticipantId ? participants.find((item) => item.id === currentSheet.activityParticipantId) ?? null : null;
        const selectedCourseSnapshot = currentCourse ? courseData.snapshots.find((item) => item.id === currentSheet?.courseSnapshotId) ?? courseData.snapshots.find((item) => item.id === currentCourse.configurationSnapshotId) : undefined;
        const canonicalSnapshot = currentCourse ? courseData.rulesetSnapshots.find((item) => item.id === currentSheet?.rulesetSnapshotId) ?? courseData.rulesetSnapshots.find((item) => item.id === currentCourse.rulesetSnapshotId) ?? selectedCourseSnapshot?.rulesetSnapshot ?? null : null;
        const courseTargets: ScoreTargetView[] = selectedCourseSnapshot ? selectedCourseSnapshot.targets.map(({ target, components }) => ({ id: target.id, activityId: target.activityId, courseId: target.courseId, number: target.number, targetTypeId: target.kind === "simple" ? target.targetTypeId : target.targetTypeId ?? components[0]?.component.targetTypeId ?? "", isComposite: target.kind === "composite", compositeType: target.kind === "composite" ? target.compositeType : undefined, componentCount: target.kind === "composite" ? components.length : undefined })).sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })) : currentCourse ? courseData.targets.filter((item) => item.courseId === currentCourse.id).sort((a, b) => a.number.localeCompare(b.number, undefined, { numeric: true })).map((target) => {
          const components = courseData.components.filter((item) => item.activityTargetId === target.id).sort((a, b) => a.order - b.order);
          return { id: target.id, activityId: target.activityId, courseId: target.courseId, number: target.number, targetTypeId: target.kind === "simple" ? target.targetTypeId : target.targetTypeId ?? components[0]?.targetTypeId ?? "", isComposite: target.kind === "composite", compositeType: target.kind === "composite" ? target.compositeType : undefined, componentCount: target.kind === "composite" ? components.length : undefined };
        }) : [];
        const snapshotView: RulesetSnapshotView | null = canonicalSnapshot ? {
          ...canonicalSnapshot,
          configuration: {
            scoringRules: canonicalSnapshot.configuration.scoringRules,
            targetZones: canonicalSnapshot.configuration.targetZones,
            shootingFormats: canonicalSnapshot.configuration.shootingFormats?.map((format) => ({ id: format.id, name: format.name, description: format.description, arrowsPerTarget: format.arrowsPerShootingUnit, arrowsMode: format.arrowsMode ?? "fixed", stopAfterScoringHit: format.stopAfterScoringHit, spotCountingEnabled: format.spotCounting.enabled, scoreOverrides: format.arrowScoringOverrides ?? [] })),
            additionalRules: { ...canonicalSnapshot.configuration.additionalRules, categories: canonicalSnapshot.configuration.categories ?? [] },
          },
        } : null;
        if (!active) return;
        setActivity(currentActivity ?? null); setSheet(currentSheet); setCourse(currentCourse); setArcher(currentArcher); setParticipant(currentParticipant); setTargets(courseTargets); setTargetTypes(referenceData.targetTypes); setSnapshot(snapshotView); setLoaded(true);
      } catch (reason) {
        if (active) { console.error("Impossible de charger cette feuille de marque.", reason); setLoaded(true); }
      }
    }
    void load();
    return () => { active = false; };
  }, [activityId, scoreSheetId]);

  const isCompetition =
    activity?.type === "competition" ||
    activity?.type === "friendly_competition";

  const isTemporary = Boolean(sheet && !sheet.archerProfileId);
  const firstName = archer?.firstName || sheet?.archerIdentity?.firstName || "";
  const lastName = archer?.lastName || sheet?.archerIdentity?.lastName || "";
  const birthDate = archer?.birthDate || sheet?.archerIdentity?.birthDate;

  const formats = snapshot?.configuration.shootingFormats || [];
  const activeFormats = formats;
  const selectedFormat =
    activeFormats.find((item) => item.id === sheet?.shootingFormatId) ||
    activeFormats[0] ||
    null;

  const categories = (
    (snapshot?.configuration.additionalRules?.categories as Array<{
      id: string;
      code?: string;
      name: string;
    }> | undefined) || []
  );

  const scoringCategoryId =
    sheet?.scoringCategoryId ||
    participant?.confirmedCategoryId ||
    participant?.declaredCategoryId ||
    categories[0]?.id ||
    "";

  const [categoryChoice, setCategoryChoice] = useState("");
  const [formatChoice, setFormatChoice] = useState("");

  function getTypeName(id: string) {
    return targetTypes.find((item) => item.id === id)?.name || "Type inconnu";
  }

  function saveSheet(updated: ScoreSheet) {
    const all = read<ScoreSheet>(KEYS.scoreSheets);
    const next = all.map((item) => item.id === updated.id ? updated : item);
    localStorage.setItem(KEYS.scoreSheets, JSON.stringify(next));
    setSheet(updated);
  }

  function getEntries() {
    return sheet?.scoreEntries || [];
  }

  function getEntry(targetId: string, componentIndex: number, shotNumber: number) {
    return getEntries().find(
      (item) =>
        item.targetId === targetId &&
        item.componentIndex === componentIndex &&
        item.shotNumber === shotNumber
    );
  }

  function scoreFor(
    targetTypeId: string,
    zoneId: string,
    shotNumber: number
  ) {
    if (!snapshot) return 0;

    const format = selectedFormat;
    const override = format?.scoreOverrides?.find(
      (item) =>
        item.shotNumber === shotNumber &&
        item.targetZoneId === zoneId
    );
    if (override) return override.points;

    const rule = snapshot.configuration.scoringRules.find(
      (item) =>
        item.categoryId === (categoryChoice || scoringCategoryId) &&
        item.targetTypeId === targetTypeId &&
        item.targetZoneId === zoneId &&
        item.result === "hit" &&
        (item.shotNumber === undefined || item.shotNumber === shotNumber)
    );

    return rule?.points ?? 0;
  }

  function setShot(
    target: ScoreTargetView,
    componentIndex: number,
    shotNumber: number,
    value: string
  ) {
    if (!sheet) return;

    const entries = [...getEntries()];
    const existingIndex = entries.findIndex(
      (item) =>
        item.targetId === target.id &&
        item.componentIndex === componentIndex &&
        item.shotNumber === shotNumber
    );

    const current = value
      ? {
          id: existingIndex >= 0 ? entries[existingIndex].id : crypto.randomUUID(),
          targetId: target.id,
          componentIndex,
          shotNumber,
          result: value === "__MISS__" ? "miss" as const : "hit" as const,
          hitZoneId: value === "__MISS__" ? undefined : value,
          spot: existingIndex >= 0 ? entries[existingIndex].spot : false,
          updatedAt: new Date().toISOString(),
        }
      : null;

    if (current?.result === "hit" && selectedFormat?.stopAfterScoringHit) {
      const anotherHit = entries.some(
        (item) =>
          item.targetId === target.id &&
          item.componentIndex === componentIndex &&
          item.shotNumber !== shotNumber &&
          item.result === "hit"
      );
      if (anotherHit) {
        window.alert("Ce format arrête le tir après le premier impact comptabilisé. Retirez ou modifiez d'abord l'autre impact.");
        return;
      }
    }

    const next = entries.filter((_, index) => index !== existingIndex);
    if (current) next.push(current);

    saveSheet({
      ...sheet,
      scoreEntries: next,
      updatedAt: new Date().toISOString(),
    });
  }

  function setSpot(
    target: ScoreTargetView,
    componentIndex: number,
    shotNumber: number,
    checked: boolean
  ) {
    if (!sheet) return;

    const entry = getEntry(target.id, componentIndex, shotNumber);
    if (!entry || entry.result !== "hit" || !entry.hitZoneId) {
      window.alert("Un spot ne peut être enregistré que sur un impact.");
      return;
    }

    if (checked) {
      const points = scoreFor(target.targetTypeId, entry.hitZoneId, shotNumber);
      const maximum = Math.max(
        0,
        ...snapshot!.configuration.scoringRules
          .filter(
            (rule) =>
              rule.categoryId === (categoryChoice || scoringCategoryId) &&
              rule.targetTypeId === target.targetTypeId &&
              rule.result === "hit" &&
              (rule.shotNumber === undefined || rule.shotNumber === shotNumber)
          )
          .map((rule) => rule.points)
      );

      const overrideMaximum = selectedFormat?.scoreOverrides
        ?.filter((item) => item.shotNumber === shotNumber)
        .reduce((max, item) => Math.max(max, item.points), 0);

      const effectiveMaximum = Math.max(maximum, overrideMaximum || 0);

      if (points !== effectiveMaximum) {
        window.alert("Un spot ne peut être compté que si le score sélectionné correspond au maximum possible pour cette flèche.");
        return;
      }

      const anotherSpot = getEntries().some(
        (item) =>
          item.targetId === target.id &&
          item.componentIndex === componentIndex &&
          item.shotNumber !== shotNumber &&
          item.spot
      );
      if (anotherSpot) {
        window.alert("Un seul spot peut être compté par élément physique.");
        return;
      }
    }

    const next = getEntries().map((item) =>
      item.id === entry.id
        ? { ...item, spot: checked, updatedAt: new Date().toISOString() }
        : item
    );

    saveSheet({
      ...sheet,
      scoreEntries: next,
      updatedAt: new Date().toISOString(),
    });
  }

  function targetScore(target: ScoreTargetView) {
    const count = target.isComposite ? target.componentCount || 1 : 1;
    let total = 0;
    for (let component = 0; component < count; component += 1) {
      total += getEntries()
        .filter(
          (item) =>
            item.targetId === target.id &&
            item.componentIndex === component &&
            item.result === "hit" &&
            item.hitZoneId
        )
        .reduce(
          (sum, item) =>
            sum + scoreFor(target.targetTypeId, item.hitZoneId!, item.shotNumber),
          0
        );
    }
    return total;
  }

  function targetSpots(target: ScoreTargetView) {
    return getEntries().filter(
      (item) => item.targetId === target.id && item.spot
    ).length;
  }

  const totals = useMemo(() => {
    return targets.reduce(
      (acc, target) => ({
        score: acc.score + targetScore(target),
        spots: acc.spots + targetSpots(target),
      }),
      { score: 0, spots: 0 }
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targets, sheet?.scoreEntries, categoryChoice, formatChoice]);

  function selectFormat(id: string) {
    setFormatChoice(id);
    if (!sheet) return;
    saveSheet({
      ...sheet,
      shootingFormatId: id,
      updatedAt: new Date().toISOString(),
    });
  }

  function selectCategory(id: string) {
    setCategoryChoice(id);
    if (!sheet) return;
    saveSheet({
      ...sheet,
      scoringCategoryId: id,
      updatedAt: new Date().toISOString(),
    });
  }

  function completeSheet() {
    if (!sheet) return;
    if (!window.confirm("Marquer cette feuille comme terminée ?")) return;
    saveSheet({
      ...sheet,
      status: "completed",
      updatedAt: new Date().toISOString(),
    });
  }

  if (!loaded) return <main className="p-6">Chargement de la feuille...</main>;

  if (!activity || !sheet || !course || (!archer && !sheet.archerIdentity)) {
    return (
      <main className="space-y-4 p-6">
        <h1 className="text-xl font-bold">Feuille de marque introuvable</h1>
        <p className="text-gray-600">Les informations de cette feuille ou de l’archer ne sont plus disponibles.</p>
        <Link href={`/activites/${activityId}/feuilles-de-marque`} className="text-blue-700">Retour aux feuilles de marque</Link>
      </main>
    );
  }

  const title = isCompetition ? `Score Sheet: ${activity.title}` : "Training Score Sheet";

  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <div className="flex flex-wrap justify-between gap-3 print:hidden">
        <Link href={`/activites/${activityId}/feuilles-de-marque`} className="text-sm text-blue-700">
          ← Retour aux feuilles de marque
        </Link>
        <div className="flex gap-2">
          <button onClick={() => window.print()} className="rounded-lg border px-4 py-2 text-sm">Imprimer</button>
          {sheet.status === "in_progress" && (
            <button onClick={completeSheet} className="rounded-lg bg-blue-700 px-4 py-2 text-sm text-white">Terminer la feuille</button>
          )}
        </div>
      </div>

      <article className="space-y-6 rounded-xl border bg-white p-5 print:border-0 print:p-0">
        <header className="flex items-center gap-4 border-b-2 border-gray-800 pb-4">
          <div className="flex h-20 w-20 items-center justify-center border border-dashed text-center text-xs text-gray-500">
            Logo de la compagnie
          </div>
          <div>
            <h1 className="text-xl font-bold">{title}</h1>
            <p className="text-sm text-gray-600">{activity.title}</p>
            <p className="text-xs text-gray-500">Date de remplissage : {new Date().toLocaleDateString("fr-FR")}</p>
          </div>
        </header>

        <section>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">Informations sur l’archer</h2>
            {isTemporary && <span className="rounded-full bg-amber-100 px-3 py-1 text-xs text-amber-800">Feuille temporaire</span>}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded border p-3"><p className="text-xs text-gray-500">Prénom</p><p className="font-semibold">{firstName}</p></div>
            <div className="rounded border p-3"><p className="text-xs text-gray-500">Nom</p><p className="font-semibold">{lastName}</p></div>
            {birthDate && <div className="rounded border p-3"><p className="text-xs text-gray-500">Date de naissance</p><p className="font-semibold">{formatDate(birthDate)}</p></div>}
            <div className="rounded border p-3"><p className="text-xs text-gray-500">Compagnie d’affiliation</p><p className="font-semibold">À préciser</p></div>
            <div className="rounded border p-3"><p className="text-xs text-gray-500">N° de licence</p><p className="font-semibold">Non renseigné sur cette feuille</p></div>
            <div className="rounded border p-3">
              <p className="text-xs text-gray-500">Catégorie de tir</p>
              {categories.length > 0 ? (
                <select value={categoryChoice || scoringCategoryId} onChange={(e) => selectCategory(e.target.value)} className="mt-1 w-full rounded border p-2 print:hidden">
                  {categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              ) : (
                <p className="font-semibold">{scoringCategoryId || "À déterminer"}</p>
              )}
              {categoryChoice && <p className="hidden print:block">{categories.find((item) => item.id === categoryChoice)?.name || categoryChoice}</p>}
            </div>
            <div className="rounded border p-3"><p className="text-xs text-gray-500">Parcours</p><p className="font-semibold">{course.name}</p></div>
          </div>
        </section>

        <section className="rounded-lg border p-4">
          <h2 className="text-lg font-bold">Règlement applicable</h2>
          {snapshot ? (
            <>
              <div className="mt-2 grid gap-3 sm:grid-cols-2">
                <div><p className="text-xs text-gray-500">Règlement</p><p className="font-semibold">{snapshot.rulesetName}</p></div>
                <div><p className="text-xs text-gray-500">Version</p><p className="font-semibold">{snapshot.rulesetVersion}</p></div>
                <div><p className="text-xs text-gray-500">Copie historique</p><p className="font-semibold">{formatDate(snapshot.capturedAt)}</p></div>
                <div><p className="text-xs text-gray-500">Fédération</p><p className="font-semibold">{snapshot.federationId || "Non renseignée"}</p></div>
              </div>

              {activeFormats.length > 0 ? (
                <div className="mt-4 border-t pt-3">
                  <label className="block text-sm font-medium">Format de tir</label>
                  <select value={formatChoice || selectedFormat?.id || ""} onChange={(e) => selectFormat(e.target.value)} className="mt-1 w-full rounded border p-2 print:hidden">
                    {activeFormats.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </select>
                  <p className="hidden print:block">{selectedFormat?.name}</p>
                  {selectedFormat && (
                    <p className="mt-2 text-sm text-gray-600">
                      {selectedFormat.arrowsPerTarget} flèche(s) · {selectedFormat.arrowsMode === "fixed" ? "nombre fixe" : "jusqu’au maximum"}
                      · Arrêt après impact : {selectedFormat.stopAfterScoringHit ? "oui" : "non"}
                      · Spots : {selectedFormat.spotCountingEnabled ? "oui" : "non"}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-3 rounded bg-amber-50 p-3 text-sm text-amber-800">
                  Aucun format de tir n’a été copié dans cet instantané. La saisie des scores nécessite un format configuré dans le règlement.
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 rounded bg-amber-50 p-3 text-sm text-amber-800">
              Aucun instantané historique n’est associé à ce parcours.
            </p>
          )}
        </section>

        <section className="flex flex-wrap justify-between gap-3 rounded-lg bg-gray-50 p-3">
          <div><p className="text-xs text-gray-500">État de la feuille</p><p className="font-semibold">{statusLabel(sheet.status)}</p></div>
          <div><p className="text-xs text-gray-500">Enregistrement</p><p className="font-semibold">Automatique sur cet appareil</p></div>
        </section>

        <section>
          <div className="mb-4">
            <h2 className="text-lg font-bold">Feuille de marque</h2>
            <p className="text-sm text-gray-600">{targets.length} cible(s) · Les résultats sont sauvegardés automatiquement.</p>
          </div>

          {targets.length === 0 && <p className="rounded border border-dashed p-5 text-center text-sm text-gray-500">Aucune cible n’a été définie pour ce parcours.</p>}

          {!selectedFormat && targets.length > 0 && (
            <p className="rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
              Sélectionnez ou configurez un format de tir dans le règlement avant de saisir les résultats.
            </p>
          )}

          <div className="space-y-4">
            {targets.map((target) => {
              const componentCount = target.isComposite ? target.componentCount || 1 : 1;
              const arrows = selectedFormat?.arrowsPerTarget || 0;

              return (
                <div key={target.id} className="break-inside-avoid rounded-lg border p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3">
                    <div>
                      <h3 className="font-bold">Cible {target.number}</h3>
                      <p className="text-sm text-gray-600">{getTypeName(target.targetTypeId)}</p>
                    </div>
                    {target.isComposite && (
                      <span className="rounded-full bg-gray-100 px-3 py-1 text-xs">
                        {target.compositeType || "Composite"} · {componentCount} éléments
                      </span>
                    )}
                  </div>

                  {Array.from({ length: componentCount }, (_, componentIndex) => {
                    const componentEntries = getEntries().filter(
                      (item) => item.targetId === target.id && item.componentIndex === componentIndex
                    );
                    const componentScore = componentEntries.reduce(
                      (sum, entry) =>
                        sum + (entry.result === "hit" && entry.hitZoneId
                          ? scoreFor(target.targetTypeId, entry.hitZoneId, entry.shotNumber)
                          : 0),
                      0
                    );
                    const componentSpots = componentEntries.filter((item) => item.spot).length;

                    return (
                      <div key={componentIndex} className="mt-4 rounded-lg bg-gray-50 p-3">
                        <div className="mb-3 flex flex-wrap justify-between gap-2">
                          <h4 className="font-semibold">
                            {target.isComposite ? `Élément physique ${componentIndex + 1}` : "Flèches"}
                          </h4>
                          <p className="text-sm font-semibold">
                            {componentScore} points · {componentSpots} spot(s)
                          </p>
                        </div>

                        {Array.from({ length: arrows }, (_, index) => {
                          const shotNumber = index + 1;
                          const entry = getEntry(target.id, componentIndex, shotNumber);
                          const zones = snapshot?.configuration.targetZones
                            .filter((item) => item.targetTypeId === target.targetTypeId)
                            .sort((a, b) => a.order - b.order) || [];
                          const value = entry?.result === "miss"
                            ? "__MISS__"
                            : entry?.hitZoneId || "";

                          return (
                            <div key={shotNumber} className="mb-2 grid gap-2 rounded border bg-white p-2 sm:grid-cols-[100px_1fr_100px] sm:items-center">
                              <p className="text-sm font-medium">Flèche {shotNumber}</p>
                              <select
                                value={value}
                                onChange={(e) => setShot(target, componentIndex, shotNumber, e.target.value)}
                                disabled={!selectedFormat || sheet.status !== "in_progress"}
                                className="w-full rounded border p-2 text-sm"
                              >
                                <option value="">Non renseignée</option>
                                <option value="__MISS__">Manquée — 0 point</option>
                                {zones.map((zone) => (
                                  <option key={zone.code} value={zone.code}>
                                    {zone.name} — {scoreFor(target.targetTypeId, zone.code, shotNumber)} point(s)
                                  </option>
                                ))}
                              </select>

                              <div className="flex items-center justify-between gap-2 text-sm">
                                <span className="font-semibold">
                                  {entry?.result === "hit" && entry.hitZoneId
                                    ? `${scoreFor(target.targetTypeId, entry.hitZoneId, shotNumber)} pt`
                                    : entry?.result === "miss" ? "0 pt" : "—"}
                                </span>
                                {selectedFormat?.spotCountingEnabled && (
                                  <label className="flex items-center gap-1">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(entry?.spot)}
                                      disabled={!entry || entry.result !== "hit" || sheet.status !== "in_progress"}
                                      onChange={(e) => setSpot(target, componentIndex, shotNumber, e.target.checked)}
                                    />
                                    <span>Spot</span>
                                  </label>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}

                  <div className="mt-3 flex flex-wrap justify-between border-t pt-3 font-semibold">
                    <span>Score de la cible</span>
                    <span>{targetScore(target)} points · {targetSpots(target)} spot(s)</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-lg border-2 border-gray-800 p-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h2 className="text-lg font-bold">TOTAL</h2>
            <p className="text-2xl font-bold">{totals.score} points</p>
          </div>
          {selectedFormat?.spotCountingEnabled && (
            <p className="mt-2 text-right font-semibold">{totals.spots} spot(s)</p>
          )}
          <p className="mt-2 text-xs text-gray-500">
            Le total est calculé automatiquement à partir des scores de chaque cible. Les spots sont comptés séparément et ne modifient pas le total des points.
          </p>
        </section>

        {isCompetition && (
          <section className="break-inside-avoid border-t-2 border-gray-800 pt-5">
            <h2 className="mb-4 text-lg font-bold">Validation de la feuille de marque</h2>
            <div className="grid gap-6 sm:grid-cols-2">
              {["Marqueur", "Contre-marqueur", "Archer"].map((item) => (
                <div key={item} className={item === "Archer" ? "sm:col-span-2" : ""}>
                  <p className="font-semibold">{item}</p>
                  <div className="mt-10 border-b border-gray-500" />
                  <p className="mt-2 text-xs text-gray-500">Nom et signature</p>
                </div>
              ))}
            </div>
          </section>
        )}
      </article>
    </main>
  );
}

export default function IndividualScoreSheetPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-5xl p-6">
          <p className="text-gray-600">Chargement de la feuille de marque...</p>
        </main>
      }
    >
      <IndividualScoreSheetContent />
    </Suspense>
  );
}
