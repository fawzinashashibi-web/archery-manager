export type ScoringRule = {
  id: string;

  rulesetId: string;
  categoryId: string;

  targetTypeId: string;
  targetZoneId: string;

  // Valeur attribuée à cette zone.
  points: number;

  // Période de validité de cette règle.
  effectiveFrom?: string;
  effectiveTo?: string;

  createdAt: string;
  updatedAt?: string;
};
