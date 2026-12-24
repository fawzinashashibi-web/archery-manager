export type TargetType = {
  id: string;

  // Identifiant stable et internationalisable.
  code: string;

  // Nom affiché de la cible.
  name: string;

  description?: string;

  // Famille de cible : 3D, papier, autre.
  category: "3d" | "paper" | "other";

  // Fédération ou règlement d'origine, si applicable.
  federationId?: string;
  rulesetId?: string;

  // Indique si le type de cible est disponible.
  isActive: boolean;

  createdAt: string;
  updatedAt?: string;
};
