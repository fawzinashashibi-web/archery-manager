"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { PersonalActivityRecord, ShotRecord } from "@/lib/models";
import { getPersonalActivityRecordById } from "@/lib/data/personal-activity-service";
import { buildTrainingScoringLanes } from "@/lib/data/training-score-calculation";
import { resolveSequenceArrowNumber } from "@/lib/data/shooting-configuration";

function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Date inconnue" : date.toLocaleString("fr-FR");
}

function PersonalActivityDetailContent() {
  const params = useParams<{ id: string; recordId: string }>();
  const archerProfileId = params.id;
  const [record, setRecord] = useState<PersonalActivityRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    getPersonalActivityRecordById(archerProfileId, params.recordId)
      .then((saved) => { if (active) setRecord(saved ?? null); })
      .catch((reason) => { if (active) setError(reason instanceof Error ? reason.message : "Impossible de charger cette fiche."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [archerProfileId, params.recordId]);

  const zones = record?.rulesetSnapshot.configuration.targetZones ?? [];
  const targets = useMemo(() => {
    if (!record) return [];
    const finalCount = record.scoreSheetSnapshot.validatedTargetCount ?? (record.courseSnapshot.course.targetCountValidatedAt ? record.courseSnapshot.course.validatedTargetCount : undefined);
    const ordered = record.courseSnapshot.targets.slice().sort((a, b) =>
      a.target.number.localeCompare(b.target.number, undefined, { numeric: true }),
    );
    return finalCount === undefined ? ordered : ordered.slice(0, finalCount);
  }, [record]);
  const shotsByTarget = useMemo(() => {
    const grouped = new Map<string, ShotRecord[]>();
    if (!record) return grouped;
    const shootingFormat = record.rulesetSnapshot.configuration.shootingFormats?.find(
      (item) => item.id === record.scoreSheetSnapshot.shootingFormatId,
    );
    for (const targetSnapshot of targets) {
      const lanes = buildTrainingScoringLanes(targetSnapshot, shootingFormat);
      const arrowRank = (shot: ShotRecord) => {
        const laneIndex = lanes.findIndex((lane) =>
          (lane.componentId ?? "") === (shot.targetComponentId ?? "") &&
          (lane.positionId ?? "") === (shot.targetPositionId ?? ""),
        );
        return resolveSequenceArrowNumber(lanes, laneIndex, shot.shotNumber);
      };
      const targetShots = record.shots
        .filter((shot) => shot.targetId === targetSnapshot.target.id)
        .sort((a, b) => arrowRank(a) - arrowRank(b));
      grouped.set(targetSnapshot.target.id, targetShots);
    }
    const unassigned = record.shots.filter((shot) => !shot.targetId);
    if (unassigned.length) grouped.set("__unassigned__", unassigned);
    return grouped;
  }, [record, targets]);

  return (
    <main className="min-h-screen bg-slate-50 p-4 text-slate-900 md:p-8">
      <div className="mx-auto max-w-4xl space-y-5">
        <Link href={`/archers/${archerProfileId}/activites`} className="text-sm text-blue-700 hover:underline">← Retour à Mes Activités</Link>
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {loading ? <p className="rounded-xl bg-white p-6">Chargement de la fiche…</p>
          : !record ? <section className="rounded-xl bg-white p-8 text-center"><h1 className="text-xl font-semibold">Fiche introuvable</h1><p className="mt-2 text-sm text-slate-500">Cette fiche a été supprimée ou n'appartient pas à cet archer.</p></section>
          : <>
            <header className="rounded-xl bg-white p-6 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-blue-700">Copie personnelle · entraînement</p>
              <h1 className="mt-2 text-2xl font-bold">{record.activityTitle}</h1>
              <p className="mt-1 text-slate-600">{record.courseName} · {formatDate(record.activityStartsAt)}</p>
              <p className="mt-1 text-sm text-slate-500">{record.rulesetSnapshot.rulesetName} · {record.shootingFormatName ?? "Format non précisé"}</p>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-lg bg-blue-50 p-3"><p className="text-xs text-slate-500">Score</p><p className="text-2xl font-bold text-blue-900">{record.scoreTotal}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Cibles</p><p className="text-2xl font-bold">{record.targetsShot}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Flèches</p><p className="text-2xl font-bold">{record.arrowsShot}</p></div>
                <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Spots</p><p className="text-2xl font-bold">{record.spotCount}</p></div>
              </div>
            </header>
            <section className="rounded-xl bg-white p-5 shadow-sm">
              <h2 className="text-lg font-semibold">Détail du parcours</h2>
              <div className="mt-4 space-y-4">
                {targets.map((targetSnapshot) => {
                  const target = targetSnapshot.target;
                  const shots = shotsByTarget.get(target.id) ?? [];
                  const shootingFormat = record.rulesetSnapshot.configuration.shootingFormats?.find(
                    (item) => item.id === record.scoreSheetSnapshot.shootingFormatId,
                  );
                  const scoringLanes = buildTrainingScoringLanes(targetSnapshot, shootingFormat);
                  const arrowRank = (shot: ShotRecord) => {
                    const laneIndex = scoringLanes.findIndex((lane) =>
                      (lane.componentId ?? "") === (shot.targetComponentId ?? "") &&
                      (lane.positionId ?? "") === (shot.targetPositionId ?? ""),
                    );
                    return resolveSequenceArrowNumber(scoringLanes, laneIndex, shot.shotNumber);
                  };
                  return (
                    <article key={target.id} className="rounded-lg border p-4">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="font-semibold">Cible {target.number}{target.name ? ` · ${target.name}` : ""}</h3>
                        <span className="text-sm text-slate-500">{shots.length} flèche(s)</span>
                      </div>
                      {targetSnapshot.components.length > 0 && <p className="mt-1 text-xs text-slate-500">Composants : {targetSnapshot.components.map((component) => component.component.name).join(", ")}</p>}
                      {shots.length === 0 ? <p className="mt-3 text-sm text-slate-400">Aucune flèche enregistrée sur cette cible.</p>
                        : <div className="mt-3 grid gap-2 sm:grid-cols-2">
                          {shots.map((shot) => {
                            const component = targetSnapshot.components.find((item) => item.component.id === shot.targetComponentId);
                            const zone = zones.find((item) => item.id === shot.hitZoneId);
                            const result = shot.result === "miss" ? "Manqué" : shot.result === "not_shot" ? "Non tirée" : zone?.name ?? "Touché";
                            return <div key={shot.id} className="flex items-center justify-between gap-3 rounded-md bg-slate-50 px-3 py-2 text-sm">
                              <span className="font-medium">Flèche {arrowRank(shot)}{component ? ` · ${component.component.name}` : ""}</span>
                              <span className="text-right">{result}{shot.isSpot ? " · Spot" : ""}</span>
                            </div>;
                          })}
                        </div>}
                    </article>
                  );
                })}
              </div>
            </section>
            <p className="text-xs text-slate-500">Copie personnelle indépendante, sauvegardée le {formatDate(record.savedAt)}. Elle conserve les informations de la feuille au moment de la sauvegarde.</p>
          </>}
      </div>
    </main>
  );
}

export default function PersonalActivityDetailPage() {
  return <Suspense fallback={<main className="min-h-screen bg-slate-50 p-8 text-slate-600">Chargement…</main>}><PersonalActivityDetailContent /></Suspense>;
}
