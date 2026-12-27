export type ActivityTargetShootingConfiguration = {
  id: string;

  // Cible numérotée concernée.
  activityTargetId: string;

  // Format de tir utilisé : Animal Round, Two Shoot, Field, etc.
  shootingFormatId: string;

  // Nombre de flèches autorisées par composant de comptabilisation de cette cible.
  // Le modèle historique représente certains composants via une association composant-voie ;
  // cette représentation ne doit jamais être interprétée comme un nombre de pas de tir.
  arrowsAllowed?: number;

  // Autorise une adaptation de la règle d'arrêt du format.
  stopAfterScoringHit?: boolean;

  // Méthode de calcul du score de la cible.
  // Par défaut, celle du format de tir est utilisée.
  scoreAggregation?: "sum" | "first_hit";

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
