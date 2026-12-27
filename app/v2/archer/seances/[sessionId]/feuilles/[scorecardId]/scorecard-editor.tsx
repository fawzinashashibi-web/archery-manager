"use client";

import Image from "next/image";
import {saveArcherTrainingParticipantArrowAction} from "@/app/v2/archer/training-participant-actions";
type Lane={targetId:string;targetNumber:number;targetName:string;photoUrl?:string;componentId:string;positionId:string;label:string;arrowsAllowed:number;zones:Array<{id:string;code:string;name:string;isSpot:boolean;points:number}>;arrows:Array<{shotNumber:number;result:string;hitZoneId:string}>};
export default function ArcherTrainingParticipantScorecardEditor({sessionId,scorecardId,lanes}:{sessionId:string;scorecardId:string;lanes:Lane[]}){
 return <div className="space-y-5">{lanes.map(lane=><section key={`${lane.targetId}:${lane.componentId}:${lane.positionId}`} className="space-y-3 rounded-xl border border-slate-200 p-4">
  <div><h2 className="font-semibold">{lane.targetName}</h2><p className="text-sm text-slate-600">{lane.label}</p><p className="text-xs text-slate-500">{lane.arrowsAllowed} flèche(s) autorisée(s)</p></div>
  {lane.photoUrl?<Image src={lane.photoUrl} alt={lane.targetName} width={1200} height={800} unoptimized className="max-h-64 w-full rounded-lg object-contain"/>:null}
  {lane.arrows.map(arrow=><form key={arrow.shotNumber} action={saveArcherTrainingParticipantArrowAction} className="grid gap-2 rounded-lg bg-slate-50 p-3 sm:grid-cols-[auto_1fr_1fr_auto] sm:items-end">
   <strong className="text-sm">Flèche {arrow.shotNumber}</strong>
   <input type="hidden" name="session_id" value={sessionId}/><input type="hidden" name="scorecard_id" value={scorecardId}/>
   <input type="hidden" name="target_id" value={lane.targetId}/><input type="hidden" name="target_number" value={lane.targetNumber}/>
   <input type="hidden" name="target_component_id" value={lane.componentId}/><input type="hidden" name="target_position_id" value={lane.positionId}/>
   <input type="hidden" name="shot_number" value={arrow.shotNumber}/>
   <label className="block space-y-1 text-xs">Résultat<select name="result" defaultValue={arrow.result} required className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"><option value="">À renseigner</option><option value="hit">Touché</option><option value="miss">Manqué</option></select></label>
   <label className="block space-y-1 text-xs">Zone d’impact<select name="hit_zone" defaultValue={lane.zones.find(zone=>zone.id===arrow.hitZoneId)?`${arrow.hitZoneId}|${lane.zones.find(zone=>zone.id===arrow.hitZoneId)!.code}|${lane.zones.find(zone=>zone.id===arrow.hitZoneId)!.isSpot?"1":"0"}`:""} className="w-full rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"><option value="">Sélectionner une zone</option>{lane.zones.map(zone=><option key={zone.id} value={`${zone.id}|${zone.code}|${zone.isSpot?"1":"0"}`}>{zone.name} · {zone.isSpot?"Spot":`${zone.points} pts`}</option>)}</select></label>
   <button type="submit" className="rounded-lg bg-blue-700 px-3 py-2 text-sm font-medium text-white">Enregistrer</button>
  </form>)}
 </section>)}{lanes.length===0?<p className="rounded-lg border border-dashed p-4 text-sm text-slate-600">Aucune voie de comptabilisation n’a été définie sur ce parcours.</p>:null}</div>;
}
