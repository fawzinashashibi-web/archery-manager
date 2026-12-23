export type TrainingScoreZone = {
  id?: string;
  targetTypeId: string;
  code: string;
  name: string;
  order: number;
  isSpot?: boolean;
};

export type TrainingScoreFormat = {
  code?: string;
  name?: string;
};

function normalize(value: string | undefined): string {
  return (value ?? "").trim().toLocaleUpperCase("fr").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[\s-]+/g, "_");
}

/**
 * Returns only score zones belonging to the selected training format.
 * The reference store can contain zones for several rulesets on the same
 * target type, so filtering by target type alone is never sufficient.
 * Spot is deliberately excluded: it is recorded by its own checkbox.
 */
export function selectTrainingScoreZones(
  zones: readonly TrainingScoreZone[],
  targetTypeId: string,
  format?: TrainingScoreFormat | null,
  rulesetName?: string,
): TrainingScoreZone[] {
  const identity = [format?.code, format?.name, rulesetName].map(normalize).join("_");
  const isAnimalRound = identity.includes("ANIMAL_ROUND");
  const isTwoShoot = identity.includes("TWO_SHOOT");

  const candidates = zones
    .filter((zone) => zone.targetTypeId === targetTypeId)
    .filter((zone) => !zone.isSpot && normalize(zone.code) !== "SPOT" && normalize(zone.name) !== "SPOT");

  if (isAnimalRound) {
    const allowed = ["KILL", "WOUND"];
    return allowed
      .map((code) => candidates.find((zone) => normalize(zone.code) === code))
      .filter((zone): zone is TrainingScoreZone => Boolean(zone))
      .sort((a, b) => a.order - b.order);
  }

  if (isTwoShoot) {
    const find = (primaryCode: string, legacyCode?: string) =>
      candidates.find((zone) => normalize(zone.code) === primaryCode)
      ?? (legacyCode ? candidates.find((zone) => normalize(zone.code) === legacyCode) : undefined);
    const selected = [
      find("VITAL_KILL"),
      find("TWO_KILL", "KILL"),
      find("WOUNDED", "WOUND"),
    ].filter((zone): zone is TrainingScoreZone => Boolean(zone));
    return selected.sort((a, b) => a.order - b.order);
  }

  return candidates.sort((a, b) => a.order - b.order);
}
