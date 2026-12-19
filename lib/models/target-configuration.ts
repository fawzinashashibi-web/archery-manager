export type TargetConfiguration = {
  id: string;

  // Type de cible auquel cette configuration appartient.
  targetTypeId: string;

  // Identifiant stable de la configuration.
  code: string;

  // Nom de la configuration.
  name: string;

  description?: string;

  // Image ou illustration représentant la configuration.
  imageUrl?: string;

  // Dimensions physiques, si elles sont connues.
  width?: number;
  height?: number;
  dimensionUnit?: "mm" | "cm" | "m" | "inch";

  // Paramètres complémentaires propres à la configuration.
  properties?: Record<string, unknown>;

  // Disponibilité de la configuration.
  isActive: boolean;

  createdAt: string;
  updatedAt?: string;
};
