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
  return (value ?? "")
    .trim()
    .toLocaleUpperCase("fr")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function getTrainingScoreFormatKind(format?: TrainingScoreFormat | null, rulesetName?: string): "animal_round" | "two_shoot" | "other" | "unknown" {
  if (!format && !rulesetName) return "unknown";
  const identity = [format?.code, format?.name, rulesetName].map(normalize).filter(Boolean).join("_");
  const compact = identity.replace(/_/g, "");
  if (compact.includes("ANIMALROUND")) return "animal_round";
  if (compact.includes("TWOSHOOT")) return "two_shoot";
  return "other";
}

/**
 * Liste blanche des zones de score de la feuille d'entraînement.
 * Animal Round : Kill et Wound (Miss est un choix fixe de l'écran).
 * Two-shoot : Vital Kill, Kill et Wound (Miss est un choix fixe).
 * Spot n'est jamais une zone de score : il reste une case indépendante.
 */
export function selectTrainingScoreZones(
  zones: readonly TrainingScoreZone[],
  targetTypeId: string,
  format?: TrainingScoreFormat | null,
  rulesetName?: string,
): TrainingScoreZone[] {
  const kind = getTrainingScoreFormatKind(format, rulesetName);
  if (kind === "unknown") return [];

  const candidates = zones
    .filter((zone) => zone.targetTypeId === targetTypeId)
    .filter((zone) => {
      const code = normalize(zone.code);
      const name = normalize(zone.name);
      return !zone.isSpot && code !== "SPOT" && name !== "SPOT" && !code.includes("SPOT");
    });

  if (kind === "animal_round") {
    return ["KILL", "WOUND"]
      .map((code) => candidates.find((zone) => normalize(zone.code) === code))
      .filter((zone): zone is TrainingScoreZone => Boolean(zone));
  }

  if (kind === "two_shoot") {
    const find = (codes: string[]) =>
      codes.map((code) => candidates.find((zone) => normalize(zone.code) === code))
        .find((zone): zone is TrainingScoreZone => Boolean(zone));
    return [
      find(["VITAL_KILL"]),
      find(["TWO_KILL", "KILL"]),
      find(["WOUNDED", "WOUND"]),
    ].filter((zone): zone is TrainingScoreZone => Boolean(zone));
  }

  return candidates.sort((a, b) => a.order - b.order);
}
