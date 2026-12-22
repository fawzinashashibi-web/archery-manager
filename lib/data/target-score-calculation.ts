import type { ShotRecord } from "@/lib/models";

export type TargetScoreLane<TLane> = {
  lane: TLane;
  shots: readonly ShotRecord[];
};

/**
 * Calcule le score d'une cible :
 * - sum : additionne les points de toutes les flèches de toutes les composantes ;
 * - first_hit : retient exclusivement la première flèche touchante.
 *
 * Le numéro de flèche détermine l'ordre au sein d'une séquence. En cas d'égalité
 * entre séquences distinctes, l'ordre des composantes fournit un résultat stable.
 */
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
      .filter(({ shot }) => shot.result === "hit" && Boolean(shot.hitZoneId))
      .sort((a, b) => a.shot.shotNumber - b.shot.shotNumber || a.laneIndex - b.laneIndex)[0];

    return firstHit ? getPoints(firstHit.lane, firstHit.shot) : 0;
  }

  return entries.reduce((sum, entry) => sum + getPoints(entry.lane, entry.shot), 0);
}
