export type EquipmentRuleEffect =
  | "allowed"
  | "prohibited"
  | "required"
  | "limited";

export type EquipmentRuleOperator =
  | "equals"
  | "not_equals"
  | "greater_than"
  | "greater_than_or_equal"
  | "less_than"
  | "less_than_or_equal"
  | "contains"
  | "not_contains";

export type RulesetEquipmentRule = {
  id: string;

  // Règlement sportif auquel cette règle appartient.
  rulesetId: string;

  // Catégorie concernée, si la règle ne s'applique
  // qu'à certaines catégories.
  categoryId?: string;

  // Type de matériel concerné.
  equipmentTypeId: string;

  // Caractéristique technique contrôlée.
  // Exemple : drawWeight, arrowSpeed, accessoryType.
  property: string;

  // Condition à vérifier.
  operator: EquipmentRuleOperator;

  // Valeur de référence de la règle.
  value: string | number | boolean;

  // Conséquence prévue par le règlement.
  effect: EquipmentRuleEffect;

  // Explication de la règle.
  description?: string;

  // Référence à la source réglementaire.
  sourceReference?: string;

  // Période d'application.
  effectiveFrom?: string;
  effectiveTo?: string;

  isActive: boolean;

  createdAt: string;
  updatedAt?: string;
};
