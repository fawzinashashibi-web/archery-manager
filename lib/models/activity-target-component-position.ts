export type ActivityTargetComponentPosition = {
  id: string;

  // Composant physique concerné.
  targetComponentId: string;

  // Position de tir associée.
  targetPositionId: string;

  // Ordre de passage sur ce composant.
  order: number;

  // Nombre de flèches autorisées pour cette association.
  // La valeur peut être précisée par le format de tir
  // ou par la configuration particulière de la cible.
  arrowsAllowed?: number;

  createdAt: string;
  updatedAt?: string;
};
