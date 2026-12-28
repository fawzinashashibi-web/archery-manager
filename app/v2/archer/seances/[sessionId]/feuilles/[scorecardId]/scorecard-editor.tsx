"use client";

import Image from "next/image";
import { saveArcherTrainingParticipantArrowAction } from "@/app/v2/archer/training-participant-actions";

type Lane = {
  targetId: string;
  targetNumber: number;
  targetName: string;
  photoUrl?: string;
  componentId: string;
  positionId: string;
  label: string;
  arrowsAllowed: number;
  isAnimalRound: boolean;
  isTwoShoot: boolean;
  zones: Array<{ id: string; code: string; name: string; isSpot: boolean; pointsByShot: number[] }>;
  arrows: Array<{ shotNumber: number; result: string; hitZoneId: string; isSpot: boolean }>;
};

function labelForZone(zone: Lane["zones"][number]) {
  const code = zone.code.trim().toUpperCase().replace(/[ -]+/g, "_");
  if (code === "WOUND" || code === "WOUNDED") return "Wound";
  if (code === "VITAL_KILL") return "Vital kill";
  if (code === "TWO_KILL" || code === "KILL") return "Kill";
  return zone.name;
}

export default function ArcherTrainingParticipantScorecardEditor({
  sessionId, scorecardId, lanes,
}: { sessionId: string; scorecardId: string; lanes: Lane[] }) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-bold">Feuille de marque</h2>
        <p className="text-sm text-slate-600">{[...new Set(lanes.map((lane) => lane.targetId))].length} cible(s) · Chaque modification est enregistrée automatiquement.</p>
      </div>
      {lanes.map((lane) => (
        <article key={`${lane.targetId}:${lane.componentId}:${lane.positionId}`} className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <header className="border-b bg-slate-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Cible {lane.targetNumber}</p>
            <h3 className="font-bold">{lane.targetName}</h3>
            {lane.label !== "Cible simple" ? <p className="text-sm text-slate-600">{lane.label}</p> : <p className="text-sm text-slate-600">Cible</p>}
          </header>
          {lane.photoUrl ? <div className="p-3"><Image src={lane.photoUrl} alt={lane.targetName} width={1200} height={800} unoptimized className="max-h-64 w-full rounded-lg object-contain" /></div> : null}
          <div className="divide-y">
            {lane.arrows.map((arrow) => {
              const selected = arrow.result === "miss" ? "miss" : arrow.hitZoneId;
              const selectedZone = lane.zones.find((zone) => zone.id === arrow.hitZoneId);
              const maxPoints = Math.max(0, ...lane.zones.map((zone) => zone.pointsByShot[arrow.shotNumber - 1] ?? 0));
              const selectedPoints = selectedZone?.pointsByShot[arrow.shotNumber - 1] ?? 0;
              return (
                <form key={arrow.shotNumber} action={saveArcherTrainingParticipantArrowAction} className="grid gap-3 p-3 lg:grid-cols-[minmax(100px,0.65fr)_minmax(0,3fr)_minmax(100px,0.5fr)] lg:items-center">
                  <input type="hidden" name="session_id" value={sessionId} />
                  <input type="hidden" name="scorecard_id" value={scorecardId} />
                  <input type="hidden" name="target_id" value={lane.targetId} />
                  <input type="hidden" name="target_number" value={lane.targetNumber} />
                  <input type="hidden" name="target_component_id" value={lane.componentId} />
                  <input type="hidden" name="target_position_id" value={lane.positionId} />
                  <input type="hidden" name="shot_number" value={arrow.shotNumber} />
                  <input type="hidden" name="animal_round" value={lane.isAnimalRound && lane.arrowsAllowed === 3 ? "true" : "false"} />
                  <div><h4 className="text-sm font-semibold">Flèche {arrow.shotNumber}</h4><p className="text-xs text-slate-500">{selected === "miss" ? "Miss · 0 pt" : selectedZone ? `${selectedPoints} pt` : "—"}</p></div>
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Score de la flèche ${arrow.shotNumber}`}>
                    <label className="flex cursor-pointer items-center gap-1 rounded border bg-white px-2 py-1.5 text-xs">
                      <input type="radio" name="mark" value="miss" defaultChecked={selected === "miss"} onChange={(event) => event.currentTarget.form?.requestSubmit()} />
                      Miss · 0
                    </label>
                    {lane.zones.filter((zone) => !zone.isSpot && (zone.pointsByShot[arrow.shotNumber - 1] ?? 0) > 0).map((zone) => (
                      <label key={zone.id} className="flex cursor-pointer items-center gap-1 rounded border bg-white px-2 py-1.5 text-xs">
                        <input type="radio" name="mark" value={`hit|${zone.id}|${zone.code}`} defaultChecked={selected === zone.id} onChange={(event) => event.currentTarget.form?.requestSubmit()} />
                        {labelForZone(zone)} · {zone.pointsByShot[arrow.shotNumber - 1]} pt
                      </label>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 lg:justify-end">
                    {(lane.isAnimalRound || lane.isTwoShoot) ? (
                      <label className="inline-flex items-center gap-1 text-xs">
                        <input type="checkbox" name="is_spot" value="true" defaultChecked={arrow.isSpot} disabled={!selectedZone || selectedPoints !== maxPoints} onChange={(event) => event.currentTarget.form?.requestSubmit()} />
                        Spot
                      </label>
                    ) : null}
                    <button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-xs font-medium text-white">Enregistrer</button>
                  </div>
                </form>
              );
            })}
          </div>
        </article>
      ))}
      {lanes.length === 0 ? <p className="rounded-lg border border-dashed p-4 text-sm text-slate-600">Aucune voie de comptabilisation n’a été définie sur ce parcours.</p> : null}
    </section>
  );
}
