"use client";

import Image from "next/image";
import { saveArcherTrainingParticipantArrowAction, validateArcherTrainingParticipantTargetAction } from "@/app/v2/archer/training-participant-actions";

type Lane = {
  targetId: string;
  targetNumber: number;
  targetName: string;
  photoUrl?: string;
  componentId: string;
  positionId: string;
  label: string;
  arrowsAllowed: number;
  scoreAggregation: "sum" | "first_hit";
  isAnimalRound: boolean;
  isTwoShoot: boolean;
  zones: Array<{ id: string; code: string; name: string; isSpot: boolean; pointsByShot: number[] }>;
  arrows: Array<{ shotNumber: number; sequenceNumber: number; result: string; hitZoneId: string; isSpot: boolean }>;
};

function labelForZone(zone: Lane["zones"][number]) {
  const code = zone.code.trim().toUpperCase().replace(/[ -]+/g, "_");
  if (code === "WOUND" || code === "WOUNDED") return "Wound";
  if (code === "VITAL_KILL") return "Vital kill";
  if (code === "TWO_KILL" || code === "KILL") return "Kill";
  return zone.name;
}

function arrowPoints(lane: Lane, shotNumber: number) {
  const arrow = lane.arrows.find((item) => item.shotNumber === shotNumber);
  if (!arrow || arrow.result !== "hit" || !arrow.hitZoneId) return 0;
  return lane.zones.find((zone) => zone.id === arrow.hitZoneId)?.pointsByShot[shotNumber - 1] ?? 0;
}

export default function ArcherTrainingParticipantScorecardEditor({
  sessionId, scorecardId, lanes, validatedTargetIds,
}: { sessionId: string; scorecardId: string; lanes: Lane[]; validatedTargetIds: string[] }) {
  const targetGroups = Array.from(lanes.reduce((groups, lane) => {
    const group = groups.get(lane.targetId) ?? [];
    group.push(lane);
    groups.set(lane.targetId, group);
    return groups;
  }, new Map<string, Lane[]>()).entries());

  let cumulativeScore = 0;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Feuille de marque</h2>
        <p className="text-sm text-slate-600">{targetGroups.length} cible(s) · Chaque modification est enregistrée automatiquement.</p>
      </div>
      {targetGroups.map(([targetId, targetLanes]) => {
        const firstHit = targetLanes.flatMap((lane) => lane.arrows.map((arrow) => ({
          lane, arrow, points: arrowPoints(lane, arrow.shotNumber),
        }))).find((entry) => entry.arrow.result === "hit" && entry.points > 0);
        const scoreAggregation = targetLanes[0]?.scoreAggregation ?? "sum";
        const targetScore = scoreAggregation === "first_hit"
          ? firstHit?.points ?? 0
          : targetLanes.reduce((sum, lane) => sum + lane.arrows.reduce((laneSum, arrow) => laneSum + arrowPoints(lane, arrow.shotNumber), 0), 0);
        const spots = targetLanes.reduce((sum, lane) => sum + lane.arrows.filter((arrow) => arrow.isSpot).length, 0);
        cumulativeScore += targetScore;
        const targetCumulative = cumulativeScore;
        return (
          <article key={targetId} className="scorecard-print-target overflow-hidden rounded-lg border border-slate-200 bg-white">
            <header className="border-b bg-slate-50 p-3 scorecard-screen-only">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cible {targetLanes[0].targetNumber}</p>
              <h3 className="font-bold">{targetLanes[0].targetName}</h3>
            </header>
            {targetLanes.map((lane) => {
              const animalSequence = targetLanes.flatMap((sequenceLane) => sequenceLane.arrows.map((sequenceArrow) => ({
                target_id: sequenceLane.targetId,
                target_component_id: sequenceLane.componentId || null,
                target_position_id: sequenceLane.positionId || null,
                shot_number: sequenceArrow.shotNumber,
              })));
              const laneFirstHit = firstHit?.lane === lane;
              const laneSubtotal = scoreAggregation === "first_hit"
                ? (laneFirstHit ? firstHit?.points ?? 0 : 0)
                : lane.arrows.reduce((sum, arrow) => sum + arrowPoints(lane, arrow.shotNumber), 0);
              return (
                <section key={`${lane.componentId}:${lane.positionId}`} className="border-b last:border-b-0">
                  {lane.photoUrl ? <div className="p-3 scorecard-photo"><Image src={lane.photoUrl} alt={lane.targetName} width={1200} height={800} unoptimized className="max-h-64 w-full rounded-lg object-contain" /></div> : null}
                  {lane.label !== "Cible simple" ? <h4 className="px-3 pt-3 text-sm font-semibold">{lane.label}</h4> : <h4 className="px-3 pt-3 text-sm font-semibold">Cible</h4>}
                  <div className="divide-y">
                    {lane.arrows.map((arrow) => {
                      const selected = arrow.result === "miss" ? "miss" : arrow.hitZoneId;
                      const selectedZone = lane.zones.find((zone) => zone.id === arrow.hitZoneId);
                      const selectedPoints = selectedZone?.pointsByShot[arrow.shotNumber - 1] ?? 0;
                      const maxPoints = Math.max(0, ...lane.zones.filter((zone) => !zone.isSpot).map((zone) => zone.pointsByShot[arrow.shotNumber - 1] ?? 0));
                      return (
                        <form key={arrow.shotNumber} action={saveArcherTrainingParticipantArrowAction} className="scorecard-arrow-entry grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 p-3 lg:grid-cols-[minmax(100px,0.65fr)_minmax(0,3fr)_auto]">
                          <input type="hidden" name="session_id" value={sessionId} />
                          <input type="hidden" name="scorecard_id" value={scorecardId} />
                          <input type="hidden" name="target_id" value={lane.targetId} />
                          <input type="hidden" name="target_number" value={lane.targetNumber} />
                          <input type="hidden" name="target_component_id" value={lane.componentId} />
                          <input type="hidden" name="target_position_id" value={lane.positionId} />
                          <input type="hidden" name="shot_number" value={arrow.shotNumber} />
                          <input type="hidden" name="animal_round" value={lane.isAnimalRound ? "true" : "false"} />
                          {lane.isAnimalRound ? <input type="hidden" name="animal_sequence" value={JSON.stringify(animalSequence)} /> : null}
                          <div className="flex flex-row flex-wrap items-center gap-2"><h5 className="whitespace-nowrap text-sm font-semibold">Flèche {arrow.sequenceNumber}</h5><p className="whitespace-nowrap text-xs text-slate-500">{selected === "miss" ? "Miss · 0 pt" : selectedZone ? `${selectedPoints} pt` : "—"}</p></div>
                          <div className="flex min-w-0 flex-nowrap gap-1.5 overflow-x-auto pb-1" role="radiogroup" aria-label={`Score de la flèche ${arrow.sequenceNumber}`}>
                            <label className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded border bg-white px-2 py-1.5 text-xs">
                              <input type="radio" name="mark" value="miss" defaultChecked={selected === "miss"} onChange={(event) => event.currentTarget.form?.requestSubmit()} />
                              Miss · 0
                            </label>
                            {lane.zones.filter((zone) => !zone.isSpot && (zone.pointsByShot[arrow.shotNumber - 1] ?? 0) > 0).map((zone) => (
                              <label key={zone.id} className="flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded border bg-white px-2 py-1.5 text-xs">
                                <input type="radio" name="mark" value={`hit|${zone.id}|${zone.code}`} defaultChecked={selected === zone.id} onChange={(event) => event.currentTarget.form?.requestSubmit()} />
                                {labelForZone(zone)} · {zone.pointsByShot[arrow.shotNumber - 1]} pt
                              </label>
                            ))}
                          </div>
                          <div className="flex items-center justify-end gap-3">
                            {(lane.isAnimalRound || lane.isTwoShoot) ? (
                              <label className="inline-flex items-center gap-1 text-xs">
                                <input type="checkbox" name="is_spot" value="true" defaultChecked={arrow.isSpot} disabled={!selectedZone || maxPoints <= 0 || selectedPoints !== maxPoints} onChange={(event) => event.currentTarget.form?.requestSubmit()} />
                                Spot · {selectedZone ? selectedPoints : 0} pt
                              </label>
                            ) : null}
                          </div>
                        </form>
                      );
                    })}
                  </div>
                  <div className="flex justify-end gap-2 bg-slate-50 px-3 py-2 text-sm"><span className="text-slate-500">Sous-total</span><strong>{laneSubtotal} pt</strong></div>
                </section>
              );
            })}
            <div className="scorecard-print-only scorecard-compact-row">
              <strong className="scorecard-compact-target"><small>Cible</small>{targetLanes[0].targetNumber} · {targetLanes[0].targetName}</strong>
              <div className="scorecard-compact-arrows"><small className="scorecard-compact-heading">Flèches · valeurs possibles / choix</small>
                {targetLanes.flatMap((lane) => lane.arrows.map((arrow) => {
                  const selectedZone = lane.zones.find((zone) => zone.id === arrow.hitZoneId);
                  const selectedValue = arrow.result === "miss" ? 0 : selectedZone?.pointsByShot[arrow.shotNumber - 1] ?? 0;
                  const selectedLabel = arrow.result === "miss" ? "M" : selectedZone ? labelForZone(selectedZone) : "—";
                  const choices = [
                    ...lane.zones.filter((zone) => !zone.isSpot && (zone.pointsByShot[arrow.shotNumber - 1] ?? 0) > 0)
                      .map((zone) => ({ label: labelForZone(zone), points: zone.pointsByShot[arrow.shotNumber - 1] ?? 0, selected: zone.id === arrow.hitZoneId })),
                    { label: "M", points: 0, selected: arrow.result === "miss" },
                  ];
                  return (
                    <span className="scorecard-compact-arrow" key={lane.componentId + ":" + lane.positionId + ":" + arrow.shotNumber}>
                      <strong className="scorecard-compact-arrow-result">Flèche {arrow.sequenceNumber} · {selectedLabel} {selectedValue} pt</strong>
                      {lane.label !== "Cible simple" ? <small className="scorecard-compact-component">{lane.label}</small> : null}
                      <span className="scorecard-compact-subscores">{choices.map((choice, index) => <span key={choice.label + index} className={choice.selected ? "scorecard-choice is-selected" : "scorecard-choice"}>{choice.label} · {choice.points} pt</span>)}</span>
                    </span>
                  );
                }))}
              </div>
              <strong className="scorecard-compact-total"><small>Score cible</small>{targetScore} pt</strong>
              <strong className="scorecard-compact-total"><small>Cumul</small>{targetCumulative} pt</strong>
              <span className="scorecard-compact-spot"><small>Spot</small>{spots > 0 ? "☑" : "□"}</span>
            </div>
            <footer className="scorecard-screen-only flex flex-wrap items-center justify-between gap-3 border-t bg-slate-50 p-3">
              <p className="text-sm font-semibold">Score cible : {targetScore} pt · Cumul : {targetCumulative} pt · {spots} spot(s)</p>
              {validatedTargetIds.includes(targetId) ? (
                <span className="rounded bg-emerald-100 px-3 py-1 text-sm font-semibold text-emerald-800">✓ Validée</span>
              ) : (
                <form action={validateArcherTrainingParticipantTargetAction} className="m-0">
                  <input type="hidden" name="session_id" value={sessionId}/>
                  <input type="hidden" name="scorecard_id" value={scorecardId}/>
                  <input type="hidden" name="target_id" value={targetId}/>
                  <input type="hidden" name="target_number" value={targetLanes[0].targetNumber}/>
                  <button type="submit" className="rounded-lg border border-emerald-700 px-3 py-1 text-sm font-semibold text-emerald-800 hover:bg-emerald-50">Valider la cible</button>
                </form>
              )}
            </footer>
          </article>
        );
      })}
      <div className="scorecard-final-score scorecard-print-total">
        <span>Score final</span>
        <strong>{cumulativeScore} pt</strong>
      </div>
      {lanes.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-slate-600">Aucune voie de comptabilisation n’a été définie sur ce parcours.</p> : null}
    </section>
  );
}
