export type ShootingScoreOverride = {
  shotNumber: number;
  targetZoneId: string;
  points: number;
};

export type ShootingFormat = {
  id: string;
  rulesetId: string;

  // Code stable, indépendant du nom traduit.
  code: string;
  name: string;
  description?: string;

  // Nombre maximal de flèches par unité de tir (cible, composant ou position
  // selon la configuration de la cible).
  arrowsPerShootingUnit: number;
  arrowsMode?: "fixed" | "up_to";

  stopAfterScoringHit: boolean;
  scoreAggregation: "sum" | "highest" | "custom";

  spotCounting: {
    enabled: boolean;
    maxPerComponent?: number;
  };

  // Modifications éventuelles du score selon le rang de la flèche.
  arrowScoringOverrides?: ShootingScoreOverride[];
  additionalRules?: Record<string, unknown>;

  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
};
