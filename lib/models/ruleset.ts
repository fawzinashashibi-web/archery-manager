export type RulesetType =
  | "official"
  | "custom"
  | "hybrid";

export type RulesetStatus =
  | "draft"
  | "active"
  | "archived";

export type Ruleset = {
  id: string;

  name: string;
  description?: string;

  type: RulesetType;
  status: RulesetStatus;

  // Fédération à l'origine du règlement officiel, si applicable.
  federationId?: string;

  // Organisation propriétaire d'un règlement personnalisé.
  organizationId?: string;

  // Règlement officiel dont dérive un règlement hybride.
  basedOnRulesetId?: string;

  // Version du règlement.
  version: string;

  effectiveFrom?: string;
  effectiveTo?: string;

  // Référence à la source documentaire officielle.
  sourceUrl?: string;
  sourceLanguage?: string;

  createdAt: string;
  updatedAt?: string;
};
