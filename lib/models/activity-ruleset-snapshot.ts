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
  scoreAggregation: "sum" | "first_hit";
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
  regulationType?: "federation" | "friendly";
  capturedAt: string;

  /** Date locale de l'activité à laquelle les périodes de validité sont appliquées. */
  activityDate?: string;

  /** Missing on historical rows means validity periods cannot be guaranteed. */
  scoringRuleValidity?: ScoringRuleValidityStatus;

  configuration: {
    categories?: Array<{
      id: string;
      code: string;
      name: string;
      description?: string;
      criteria?: Record<string, unknown>;
      effectiveFrom?: string;
      effectiveTo?: string;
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
  return snapshot.scoringRuleValidity === "complete" && Boolean(snapshot.activityDate && isDateWithinValidityPeriod(snapshot.activityDate));
}

/** Returns the local calendar date represented by an activity ISO timestamp. */
export function getLocalCalendarDate(dateTime: string): string | undefined {
  const date = new Date(dateTime);
  if (Number.isNaN(date.getTime())) return undefined;
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

/** Inclusive date-only validity check. Missing bounds mean an open interval. */
export function isDateWithinValidityPeriod(
  date: string,
  effectiveFrom?: string,
  effectiveTo?: string,
): boolean {
  const normalizedDate = date.slice(0, 10);
  const isValidDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!isValidDate(normalizedDate)) return false;
  if (effectiveFrom && (!isValidDate(effectiveFrom.slice(0, 10)) || normalizedDate < effectiveFrom.slice(0, 10))) return false;
  if (effectiveTo && (!isValidDate(effectiveTo.slice(0, 10)) || normalizedDate > effectiveTo.slice(0, 10))) return false;
  return true;
}
