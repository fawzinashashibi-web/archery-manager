import type { ShotRecord } from "@/lib/models";

export type TargetScoreLane<TLane> = {
  lane: TLane;
  shots: readonly ShotRecord[];
};

/**
 * Calcule le score d'une cible :
 * - sum : additionne les points de toutes les flèches de toutes les composantes ;
 * - first_hit : retient exclusivement la première flèche qui rapporte des points.
 *
 * L'ordre des voies (composantes puis positions) définit la progression du parcours ;
 * le numéro de flèche départage les tirs successifs au sein d'une même voie.
 */
/**
 * Returns the portion of a target's score attributable to one lane.
 * For first_hit, only the lane containing the first scoring hit receives points.
 */
export function calculateTargetLaneScore<TLane>(
  aggregation: "sum" | "first_hit",
  lanes: readonly TargetScoreLane<TLane>[],
  selectedLane: TLane,
  getPoints: (lane: TLane, shot: ShotRecord) => number,
): number {
  if (aggregation === "sum") {
    const selected = lanes.find(({ lane }) => lane === selectedLane);
    return selected?.shots.reduce((sum, shot) => sum + getPoints(selectedLane, shot), 0) ?? 0;
  }

  const entries = lanes.flatMap(({ lane, shots }, laneIndex) =>
    shots.map((shot) => ({ lane, laneIndex, shot })),
  );
  const firstHit = entries
    .filter(({ lane, shot }) => shot.result === "hit" && Boolean(shot.hitZoneId) && getPoints(lane, shot) > 0)
    .sort((a, b) => a.laneIndex - b.laneIndex || a.shot.shotNumber - b.shot.shotNumber)[0];

  return firstHit?.lane === selectedLane ? getPoints(selectedLane, firstHit.shot) : 0;
}

export function calculateTargetScore<TLane>(
  aggregation: "sum" | "first_hit",
  lanes: readonly TargetScoreLane<TLane>[],
  getPoints: (lane: TLane, shot: ShotRecord) => number,
): number {
  const entries = lanes.flatMap(({ lane, shots }, laneIndex) =>
    shots.map((shot) => ({ lane, laneIndex, shot })),
  );

  if (aggregation === "first_hit") {
    const firstHit = entries
      .filter(({ lane, shot }) => shot.result === "hit" && Boolean(shot.hitZoneId) && getPoints(lane, shot) > 0)
      .sort((a, b) => a.laneIndex - b.laneIndex || a.shot.shotNumber - b.shot.shotNumber)[0];

    return firstHit ? getPoints(firstHit.lane, firstHit.shot) : 0;
  }

  return entries.reduce((sum, entry) => sum + getPoints(entry.lane, entry.shot), 0);
}
