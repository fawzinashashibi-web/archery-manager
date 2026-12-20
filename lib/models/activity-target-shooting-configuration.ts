export type ActivityTargetShootingConfiguration = {
  id: string;

  // Cible numérotée concernée.
  activityTargetId: string;

  // Format de tir utilisé : Animal Round, Two Shoot, Field, etc.
  shootingFormatId: string;

  // Nombre de flèches autorisées pour cette cible.
  // Si absent, la règle du format de tir s'applique.
  arrowsAllowed?: number;

  // Autorise une adaptation de la règle d'arrêt du format.
  stopAfterScoringHit?: boolean;

  // Méthode de calcul du score de la cible.
  // Par défaut, celle du format de tir est utilisée.
  scoreAggregation?: "sum" | "highest" | "custom";

  // Adaptation éventuelle du comptage des spots.
  spotCounting?: {
    enabled?: boolean;
    maxPerComponent?: number;
  };

  // Informations sportives complémentaires.
  additionalRules?: Record<string, unknown>;

  createdAt: string;
  updatedAt?: string;
};
