export type ActivityRulesetSnapshot = {
  id: string;

  // Parcours concerné.
  courseId: string;

  // Identification du règlement d'origine.
  rulesetId: string;
  rulesetName: string;
  rulesetVersion: string;

  // Origine du règlement.
  federationId?: string;

  // Date à laquelle la copie a été effectuée.
  capturedAt: string;

  // Copie de la configuration sportive applicable.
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

    // Autres règles sportives applicables :
    // catégories, restrictions d'équipement, etc.
    additionalRules?: Record<string, unknown>;
  };

  createdAt: string;
};
