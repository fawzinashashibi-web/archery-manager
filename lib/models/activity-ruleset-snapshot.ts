
export type ShootingScoreOverride = {
  shotNumber: number;
  targetZoneId: string;
  points: number;
};

export type ShootingFormat = {
  id: string;
  rulesetId: string;
  name: string;
  description?: string;

  // Nombre maximal de flèches par cible ou par élément physique.
  arrowsPerTarget: number;

  // "fixed" : toutes les flèches sont prévues.
  // "up_to" : le nombre de flèches peut être inférieur au maximum.
  arrowsMode: "fixed" | "up_to";

  // Après un impact comptabilisé, aucune autre flèche ne peut marquer.
  stopAfterScoringHit: boolean;

  // Comptage des spots indépendant des points.
  spotCountingEnabled: boolean;

  // Une valeur de points différente peut être définie selon le numéro
  // de la flèche et la zone touchée.
  scoreOverrides?: ShootingScoreOverride[];

  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
};

export type ActivityRulesetSnapshot = {
  id: string;
  courseId: string;
  rulesetId: string;
  rulesetName: string;
  rulesetVersion: string;
  federationId?: string;
  capturedAt: string;

  configuration: {
    scoringRules: Array<{
      categoryId: string;
      targetTypeId: string;
      targetZoneId?: string;
      shotNumber?: number;
      result: "hit" | "miss";
      points: number;
    }>;

    targetZones: Array<{
      targetTypeId: string;
      code: string;
      name: string;
      order: number;
      isSpot?: boolean;
    }>;

    // Les formats sont copiés dans l'instantané historique.
    shootingFormats?: Array<{
      id: string;
      name: string;
      description?: string;
      arrowsPerTarget: number;
      arrowsMode: "fixed" | "up_to";
      stopAfterScoringHit: boolean;
      spotCountingEnabled: boolean;
      scoreOverrides?: Array<{
        shotNumber: number;
        targetZoneId: string;
        points: number;
      }>;
    }>;

    additionalRules?: Record<string, unknown>;
  };

  createdAt: string;
};
