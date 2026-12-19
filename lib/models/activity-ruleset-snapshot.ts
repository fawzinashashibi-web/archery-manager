export type ActivityRulesetSnapshot = {
  id: string;

  // Activité concernée.
  activityId: string;

  // Identification du règlement d'origine.
  rulesetId: string;
  rulesetName: string;
  rulesetVersion: string;

  // Origine du règlement.
  federationId?: string;

  // Date à laquelle la copie de la configuration a été effectuée.
  capturedAt: string;

  // Copie intégrale de la configuration sportive applicable.
  // Elle ne doit plus dépendre des modifications ultérieures
  // du règlement d'origine.
  configuration: {
    scoringRules: Array<{
      categoryId: string;
      targetTypeId: string;
      targetZoneId: string;
      points: number;
    }>;

    targetZones: Array<{
      targetTypeId: string;
      code: string;
      name: string;
      order: number;
    }>;

    // Autres règles sportives applicables :
    // catégories, restrictions d'équipement, etc.
    additionalRules?: Record<string, unknown>;
  };

  createdAt: string;
};
