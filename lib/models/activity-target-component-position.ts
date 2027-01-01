export type ActivityTargetComponentPosition = {
  id: string;

  // Composant physique concerné.
  targetComponentId: string;

  // Voie de comptabilisation associée (ce lien ne représente pas un pas de tir).
  targetPositionId: string;

  // Ordre de ce composant de comptabilisation dans la séquence.
  order: number;

  // Nombre de flèches autorisées pour ce composant de comptabilisation.
  // La valeur peut être précisée par le format de tir
  // ou par la configuration particulière de la cible.
  arrowsAllowed?: number;

  createdAt: string;
  updatedAt?: string;
};
