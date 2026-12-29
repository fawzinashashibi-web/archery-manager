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
  sessionId, scorecardId, lanes, validatedTargetIds, markerName,
}: { sessionId: string; scorecardId: string; lanes: Lane[]; validatedTargetIds: string[]; markerName?: string }) {
  const targetGroups = Array.from(lanes.reduce((groups, lane) => {
    const group = groups.get(lane.targetId) ?? [];
    group.push(lane);
    groups.set(lane.targetId, group);
    return groups;
  }, new Map<string, Lane[]>()).entries());

  let cumulativeScore = 0;
  let cumulativeSpotCount = 0;
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Feuille de marque</h2>
        <p className="text-sm text-slate-600">{targetGroups.length} cible(s) · Chaque modification est enregistrée automatiquement.</p>
      </div>
      {targetGroups.map(([targetId, targetLanes], targetIndex) => {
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
        cumulativeSpotCount += spots;
        const printArrows = targetLanes.flatMap((lane) => lane.arrows.map((arrow) => ({ lane, arrow })));
        const printGrid = `13mm repeat(${printArrows.length}, minmax(0, 1fr)) 13mm 13mm 10mm`;
        const componentGroups = Array.from(targetLanes.reduce((groups, lane) => {
          const key = lane.componentId || "__simple__";
          const group = groups.get(key) ?? [];
          group.push(lane);
          groups.set(key, group);
          return groups;
        }, new Map<string, Lane[]>()).entries());
        const printRows = componentGroups.map(([componentId, componentLanes], componentIndex) => ({
          number: componentId === "__simple__" ? String(targetLanes[0].targetNumber) : `${targetLanes[0].targetNumber}.${componentIndex + 1}`,
          lanes: componentLanes,
        }));
        return (
          <article key={targetId} className={`scorecard-print-target overflow-hidden rounded-lg border border-slate-200 bg-white ${targetIndex === Math.ceil(targetGroups.length / 2) ? "scorecard-compact-page-two" : ""}`}>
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
            {targetIndex === 0 || targetIndex === Math.ceil(targetGroups.length / 2) ? (
              <div className="scorecard-print-only scorecard-compact-table-header">
                <div className="scorecard-compact-grid-row" style={{ gridTemplateColumns: printGrid }}>
                  <strong>N° cible / composant</strong>
                  {printArrows.map(({ arrow }) => <strong key={arrow.sequenceNumber}>Flèche {arrow.sequenceNumber}</strong>)}
                  <strong>Sous-total</strong><strong>Cumul</strong><strong>Spot</strong>
                </div>
                <div className="scorecard-compact-grid-row scorecard-compact-options" style={{ gridTemplateColumns: printGrid }}>
                  <span />
                  {printArrows.map(({ lane, arrow }) => {
                    const values = [...new Set(lane.zones.filter((zone) => !zone.isSpot).map((zone) => zone.pointsByShot[arrow.shotNumber - 1] ?? 0).filter((value) => value > 0))].sort((a, b) => b - a);
                    return <span key={arrow.sequenceNumber}>{[...values, 0].join(" / ")}</span>;
                  })}
                  <span /><span /><span />
                </div>
              </div>
            ) : null}
            {printRows.map((printRow, rowIndex) => {
              const rowSpots = printRow.lanes.reduce((sum, lane) => sum + lane.arrows.filter((arrow) => arrow.isSpot).length, 0);
              const rowScore = scoreAggregation === "first_hit"
                ? (firstHit && printRow.lanes.some((lane) => lane.componentId === firstHit.lane.componentId && lane.positionId === firstHit.lane.positionId) ? firstHit.points : 0)
                : printRow.lanes.reduce((sum, lane) => sum + lane.arrows.reduce((laneSum, arrow) => laneSum + arrowPoints(lane, arrow.shotNumber), 0), 0);
              return (
                <div key={printRow.number} className="scorecard-print-only scorecard-compact-row" style={{ gridTemplateColumns: printGrid }}>
                  <strong className="scorecard-compact-target">{printRow.number}</strong>
                  {printArrows.map(({ lane, arrow }) => {
                    const belongsToRow = printRow.lanes.some((item) => item.componentId === lane.componentId && item.positionId === lane.positionId);
                    if (!belongsToRow) return <span key={lane.componentId + ":" + lane.positionId + ":" + arrow.shotNumber} />;
                    const zone = lane.zones.find((item) => item.id === arrow.hitZoneId);
                    const points = arrow.result === "miss" ? 0 : zone?.pointsByShot[arrow.shotNumber - 1] ?? 0;
                    const value = arrow.result === "miss" ? "0" : zone ? String(points) : "—";
                    return <span className="scorecard-compact-arrow-cell" key={lane.componentId + ":" + lane.positionId + ":" + arrow.shotNumber}>{value}</span>;
                  })}
                  <strong className="scorecard-compact-total">{rowScore}</strong>
                  <strong className="scorecard-compact-total">{rowIndex === printRows.length - 1 ? targetCumulative : ""}</strong>
                  <span className="scorecard-compact-spot">{rowSpots}</span>
                </div>
              );
            })}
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
        <span className="scorecard-final-spots">Nombre de spots : <strong>{cumulativeSpotCount}</strong></span>
      </div>
      <p className="scorecard-print-only scorecard-marker-line">Marqueur : <span>{markerName || "____________________________"}</span></p>
      {lanes.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-slate-600">Aucune voie de comptabilisation n’a été définie sur ce parcours.</p> : null}
    </section>
  );
}
