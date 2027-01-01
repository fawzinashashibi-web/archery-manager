export const instant = false;

import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCurrentAccount } from "@/lib/supabase/auth";
import { createClient } from "@/lib/supabase/server";
import { calculateArcherTrainingScorecard, type ArcherTrainingScorecardMark } from "@/lib/v2/archer/training-scorecard-calculation";
import TrainingScorecardHeader from "@/lib/v2/shared/training-scorecard-header";
import ScorecardPrintActions from "@/app/v2/archer/seances/[sessionId]/feuilles/[scorecardId]/scorecard-print-actions";
import type { ActivityCourseSnapshot } from "@/lib/models";

function bowTypeLabel(value: string | null): string {
  switch (value) {
    case "compound": return "Compound";
    case "recurve": return "Recurve";
    case "longbow": return "Longbow";
    case "historical_bow": return "Historical Bow";
    default: return "Non renseigné";
  }
}

function sightLabel(value: boolean | null): string {
  return value === null ? "Non renseigné" : value ? "Avec viseur" : "Sans viseur";
}

type SharedPayload = {
  session: { title: string; training_date: string; location: string | null; planned_start_at: string | null; planned_end_at: string | null };
  course: { id: string; name: string; configuration_snapshot: ActivityCourseSnapshot };
  participant: { first_name: string; last_name: string };
  equipment: { bow_type: string | null; sight_used: boolean | null };
  scorecard: { id: string; validated_target_count: number | null };
  arrows: Array<{
    id: string; target_number: number; target_id: string; target_component_id: string | null;
    target_position_id: string | null; shot_number: number; result: "hit" | "miss" | "not_shot";
    hit_zone_id: string | null; zone_code: string | null; is_spot: boolean; created_at: string;
  }>;
};

export default async function SharedScorecardPage({
  params, searchParams,
}: {
  params: Promise<{ shareId: string }>;
  searchParams: Promise<{ copie?: string }>;
}) {
  await requireCurrentAccount();
  const [{ shareId }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const rpcName = query.copie === "1"
    ? "get_my_archer_activity_scorecard_copy"
    : "get_my_archer_training_scorecard_share_offer";
  const { data, error } = await supabase.rpc(rpcName, query.copie === "1" ? { p_copy_id: shareId } : { p_offer_id: shareId });
  if (error || !data || typeof data !== "object") notFound();
  const record = data as Record<string, unknown>;
  if (!record.payload || typeof record.payload !== "object") notFound();
  const payload = record.payload as SharedPayload;
  const snapshot = payload.course.configuration_snapshot;
  const shootingFormatId = snapshot.course.shootingFormatId;
  if (!shootingFormatId) notFound();

  const marks: ArcherTrainingScorecardMark[] = payload.arrows.map((arrow) => ({
    id: arrow.id, targetId: arrow.target_id, targetComponentId: arrow.target_component_id ?? undefined,
    targetPositionId: arrow.target_position_id ?? undefined, shotNumber: arrow.shot_number,
    result: arrow.result, hitZoneId: arrow.hit_zone_id ?? undefined, isSpot: arrow.is_spot,
    createdAt: arrow.created_at,
  }));
  const summary = calculateArcherTrainingScorecard({
    sessionId: payload.scorecard.id, snapshot, shootingFormatId,
    scoringCategoryId: snapshot.course.scoringCategoryId ?? undefined,
    marks, validatedTargetCount: payload.scorecard.validated_target_count ?? undefined,
  });

  const targetGroups = payload.arrows.reduce<Array<{ key: string; targetId: string; targetNumber: number; marks: SharedPayload["arrows"] }>>((groups, arrow) => {
    const key = [arrow.target_number, arrow.target_id].join(":");
    let group = groups.find((item) => item.key === key);
    if (!group) {
      group = { key, targetId: arrow.target_id, targetNumber: arrow.target_number, marks: [] };
      groups.push(group);
    }
    group.marks.push(arrow);
    return groups;
  }, []).map((group) => ({
    ...group,
    score: calculateArcherTrainingScorecard({
      sessionId: payload.scorecard.id,
      snapshot,
      shootingFormatId,
      scoringCategoryId: snapshot.course.scoringCategoryId ?? undefined,
      marks: marks.filter((mark) => mark.targetId === group.targetId),
      validatedTargetCount: payload.scorecard.validated_target_count ?? undefined,
    }).scoreTotal,
  }));

  return (
    <main className="v2-shell v2-auth-shell scorecard-print-root">
      <section className="v2-auth-card v2-account-card">
        <Link className="v2-auth-brand scorecard-back-link" href={query.copie === "1" ? "/v2/archer/activites/entrainements/partagees" : "/v2/notifications"}>← Retour</Link>
        <ScorecardPrintActions />
        <TrainingScorecardHeader
          sessionTitle={payload.session.title}
          trainingDate={payload.session.training_date}
          plannedStartAt={payload.session.planned_start_at}
          plannedEndAt={payload.session.planned_end_at}
          location={payload.session.location}
          courseName={payload.course.name}
          participantName={payload.participant.first_name + " " + payload.participant.last_name}
        />
        <section className="scorecard-print-only mb-2 rounded border border-slate-300 p-2 text-sm" aria-label="Catégorie et caractéristiques du tir">
          <p><strong>Catégorie de tir :</strong> {snapshot.rulesetSnapshot?.configuration.categories?.find((item) => item.id === snapshot.course.scoringCategoryId)?.name ?? "Non renseignée"}</p>
          <p><strong>Type d’arc :</strong> {bowTypeLabel(payload.equipment.bow_type)} · <strong>Viseur :</strong> {sightLabel(payload.equipment.sight_used)}</p>
        </section>
        <section className="v2-org-card scorecard-screen-only">
          <h2>Caractéristiques du tir</h2>
          <p><strong>Catégorie de tir :</strong> {snapshot.rulesetSnapshot?.configuration.categories?.find((item) => item.id === snapshot.course.scoringCategoryId)?.name ?? "Non renseignée"}</p>
          <p><strong>Type d’arc :</strong> {bowTypeLabel(payload.equipment.bow_type)} · <strong>Viseur :</strong> {sightLabel(payload.equipment.sight_used)}</p>
        </section>
        <div className="mt-4 space-y-2">
          {targetGroups.map((group) => (
            <article className="scorecard-print-target rounded-lg border border-slate-200 p-3" key={group.key}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>Cible {group.targetNumber}</strong>
                <span className="text-sm font-semibold">Score cible : {group.score} pt</span>
              </div>
              <div className="shared-scorecard-line mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                {group.marks.map((mark) => {
                  const target = snapshot.targets.find((item) => item.target.id === mark.target_id);
                  const componentIndex = target?.components.findIndex((item) => item.component.id === mark.target_component_id) ?? -1;
                  const componentLabel = componentIndex >= 0 ? ` · Composant ${group.targetNumber}.${componentIndex + 1}` : "";
                  return <span key={mark.id}>F{mark.shot_number} : {mark.result === "miss" ? "Manqué" : mark.result === "not_shot" ? "Non tirée" : mark.zone_code ?? "Touché"}{componentLabel}{mark.is_spot ? " · Spot" : ""}</span>;
                })}
              </div>
            </article>
          ))}
        </div>
        <div className="scorecard-final-score scorecard-print-total">
          <span>Score final</span>
          <strong>{summary.scoreTotal} pt</strong>
          <span className="scorecard-final-spots">Nombre de spots : <strong>{summary.spotCount}</strong></span>
        </div>
        {query.copie !== "1" ? <p className="scorecard-screen-only mt-3 text-sm text-slate-600">Cette fiche est proposée en consultation. Pour la conserver dans vos Activités, revenez à la notification et choisissez « Ajouter à mes Activités ».</p> : <p className="scorecard-screen-only mt-3 text-sm text-slate-600">Copie personnelle enregistrée dans vos Activités. La fiche originale du marqueur reste indépendante.</p>}
      </section>
    </main>
  );
}
