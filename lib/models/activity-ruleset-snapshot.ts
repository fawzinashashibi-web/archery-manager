import type { ShootingScoreOverride } from "./shooting-format";

/**
 * Copie d'un format de tir intégrée à un instantané de règlement.
 * Ce type est volontairement distinct de ShootingFormat, qui représente
 * le modèle modifiable de référence.
 */
export type ShootingFormatSnapshot = {
  id: string;
  code?: string;
  name: string;
  description?: string;
  arrowsPerShootingUnit: number;
  arrowsMode?: "fixed" | "up_to";
  stopAfterScoringHit: boolean;
  scoreAggregation: "sum" | "highest" | "custom";
  spotCounting: {
    enabled: boolean;
    maxPerComponent?: number;
  };
  arrowScoringOverrides?: ShootingScoreOverride[];
  additionalRules?: Record<string, unknown>;
};

export type ScoringRuleSnapshot = {
  id?: string;
  categoryId: string;
  targetTypeId: string;
  targetZoneId?: string;
  shotNumber?: number;
  result: "hit" | "miss";
  points: number;
  effectiveFrom?: string;
  effectiveTo?: string;
};

/** Old snapshots without this marker have unknown rule validity periods. */
export type ScoringRuleValidityStatus = "complete" | "unknown_legacy";

export type ActivityRulesetSnapshot = {
  id: string;
  courseId: string;
  rulesetId: string;
  rulesetName: string;
  rulesetVersion: string;
  federationId?: string;
  capturedAt: string;

  /** Missing on historical rows means validity periods cannot be guaranteed. */
  scoringRuleValidity?: ScoringRuleValidityStatus;

  configuration: {
    categories?: Array<{
      id: string;
      code: string;
      name: string;
      description?: string;
      criteria?: Record<string, unknown>;
    }>;

    scoringRules: ScoringRuleSnapshot[];

    targetZones: Array<{
      id?: string;
      targetTypeId: string;
      code: string;
      name: string;
      description?: string;
      order: number;
      isSpot?: boolean;
    }>;

    targetTypes?: Array<{
      id: string;
      code: string;
      name: string;
      description?: string;
      category: "3d" | "paper" | "other";
    }>;

    targetConfigurations?: Array<{
      id: string;
      targetTypeId: string;
      code: string;
      name: string;
      description?: string;
      imageUrl?: string;
      imageAssetId?: string;
      width?: number;
      height?: number;
      dimensionUnit?: "mm" | "cm" | "m" | "inch";
      properties?: Record<string, unknown>;
    }>;

    // Les formats sont copiés pour que le calcul historique ne dépende pas
    // d'une modification ultérieure du règlement de référence.
    shootingFormats?: ShootingFormatSnapshot[];

    additionalRules?: Record<string, unknown>;
  };

  createdAt: string;
};

/** Returns false for snapshots created before rule validity dates were captured. */
export function hasCompleteScoringRuleValidity(snapshot: ActivityRulesetSnapshot): boolean {
  return snapshot.scoringRuleValidity === "complete";
}
