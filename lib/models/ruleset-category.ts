export type RulesetCategory = {
  id: string;

  // Règlement auquel cette catégorie appartient.
  rulesetId: string;

  // Identifiant stable de la catégorie.
  code: string;

  // Nom affiché de la catégorie.
  name: string;

  description?: string;

  // Critères permettant de déterminer l'appartenance
  // à cette catégorie : âge, sexe, équipement, discipline, etc.
  // Leur structure dépend du règlement concerné.
  criteria?: Record<string, unknown>;

  // Période d'application éventuelle.
  effectiveFrom?: string;
  effectiveTo?: string;

  // Disponibilité de la catégorie.
  isActive: boolean;

  createdAt: string;
  updatedAt?: string;
};
