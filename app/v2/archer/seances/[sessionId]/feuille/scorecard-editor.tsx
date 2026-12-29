"use client";

import Image from "next/image";

import { saveArcherTrainingArrowAction } from "@/app/v2/archer/training-actions";

type Lane = {
 targetId:string;targetNumber:number;targetName:string;photoUrl?:string;componentId:string;componentName:string;
 positionId:string;positionCode:string;label:string;arrowsAllowed:number;
 zones:Array<{id:string;code:string;name:string;isSpot:boolean;points:number}>;
 arrows:Array<{shotNumber:number;result:string;hitZoneId:string}>;
};

export default function ArcherTrainingScorecardEditor({sessionId,courseId,lanes}:{sessionId:string;courseId:string;lanes:Lane[]}){
 const componentNumbers = new Map<string,string>();
 const nextComponentByTarget = new Map<number,number>();
 for (const lane of lanes) {
  if (!lane.componentId) continue;
  const key = lane.targetId + ":" + lane.componentId;
  if (!componentNumbers.has(key)) {
   const next = (nextComponentByTarget.get(lane.targetNumber) ?? 0) + 1;
   nextComponentByTarget.set(lane.targetNumber,next);
   componentNumbers.set(key, lane.targetNumber + "." + next);
  }
 }
 return <div className="space-y-5">
  {lanes.map((lane)=><section key={`${lane.targetId}:${lane.componentId}:${lane.positionId}`} className="scorecard-print-target space-y-3 rounded-xl border border-slate-200 p-4">
   <div className="flex flex-wrap items-baseline justify-between gap-2 scorecard-screen-only">
    <div><h2 className="font-semibold">Cible {lane.targetNumber}</h2>{lane.componentId ? <p className="text-sm text-slate-600">Composant {componentNumbers.get(lane.targetId + ":" + lane.componentId)}</p> : null}</div>
    <span className="text-xs text-slate-500">{lane.arrowsAllowed} flèche(s) autorisée(s)</span>
   </div>
   {lane.photoUrl?<Image src={lane.photoUrl} alt={lane.targetName} width={1200} height={800} unoptimized className="max-h-64 w-full rounded-lg object-contain scorecard-photo"/>:null}
   <div className="scorecard-print-only scorecard-print-line">
    <span>{lane.componentId ? "Composant " + componentNumbers.get(lane.targetId + ":" + lane.componentId) : "Cible " + lane.targetNumber}</span>
    <strong>{lane.arrows.map((arrow) => {
      const zone = lane.zones.find((item) => item.id === arrow.hitZoneId);
      const points = arrow.result === "miss" ? 0 : zone?.points ?? 0;
      const label = arrow.result === "miss" ? "M" : zone?.name ?? "—";
      return "F" + arrow.shotNumber + " " + label + " (" + points + ")";
    }).join(" · ")}</strong>
   </div>
   {lane.arrows.map((arrow)=><form key={arrow.shotNumber} action={saveArcherTrainingArrowAction} className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-end">
    <div className="text-sm font-semibold">Flèche {arrow.shotNumber}</div>
    <input type="hidden" name="session_id" value={sessionId}/>
    <input type="hidden" name="course_id" value={courseId}/>
    <input type="hidden" name="target_id" value={lane.targetId}/>
    <input type="hidden" name="target_number" value={lane.targetNumber}/>
    <input type="hidden" name="target_component_id" value={lane.componentId}/>
    <input type="hidden" name="target_position_id" value={lane.positionId}/>
    <input type="hidden" name="shot_number" value={arrow.shotNumber}/>
    <label className="block space-y-1 text-xs">Résultat
     <select name="result" defaultValue={arrow.result} required className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm">
      <option value="">À renseigner</option><option value="hit">Touché</option><option value="miss">Manqué</option>
     </select>
    </label>
    <label className="block space-y-1 text-xs">Zone d’impact (si touché)
     <select name="hit_zone_id" defaultValue={arrow.hitZoneId} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm">
      <option value="">Aucune zone</option>
      {lane.zones.map((zone)=><option key={zone.id} value={zone.id}>{zone.name} · {zone.isSpot?"Spot":`${zone.points} pts`}</option>)}
     </select>
    </label>
    <button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white">Enregistrer</button>
   </form>)}
  </section>)}
  {lanes.length===0&&<p className="rounded-lg border border-dashed p-4 text-sm text-slate-600">Aucune voie de comptabilisation n’a été définie sur ce parcours.</p>}
 </div>;
}
