export type ShootingFormat = {
  id: string;

  // Règlement auquel appartient ce format.
  rulesetId: string;

  // Identifiant stable et internationalisable.
  code: string;

  // Nom affiché : Animal Round, Two Shoot, Field, etc.
  name: string;

  description?: string;

  // Nombre de flèches autorisées pour une unité de tir.
  // La valeur effective dépendra de la configuration de la cible.
  arrowsPerShootingUnit: number;

  // Indique si le tir s'arrête après une flèche marquante.
  stopAfterScoringHit: boolean;

  // Méthode d'addition des scores des flèches et composants.
  scoreAggregation: "sum" | "highest" | "custom";

  // Règles de comptage des spots.
  spotCounting: {
    enabled: boolean;
    // Nombre maximal de spots comptabilisés par composant.
    maxPerComponent?: number;
  };

  // Modifications éventuelles du score selon le rang de la flèche.
  // Permet notamment les scores dégressifs.
  arrowScoringOverrides?: Array<{
    shotNumber: number;
    targetZoneId: string;
    points: number;
  }>;

  // Informations complémentaires pour permettre
  // l'évolution des formats sans modifier le modèle.
  additionalRules?: Record<string, unknown>;

  isActive: boolean;

  createdAt: string;
  updatedAt?: string;
};
