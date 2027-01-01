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

  // Nombre maximal de flèches par composant de comptabilisation de la cible.
  // Une cible simple peut comporter plusieurs composants de score.
  arrowsPerShootingUnit: number;
  arrowsMode?: "fixed" | "up_to";

  stopAfterScoringHit: boolean;
  scoreAggregation: "sum" | "first_hit";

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
