export type ActivityTarget = {
  id: string;

  activityId: string;

  // Numéro de la cible dans le parcours.
  number: string;

  // Type de cible pour une cible simple ou valeur historique.
  // Pour une cible composée, les composants définissent
  // individuellement leurs propres types.
  targetTypeId: string;

  // Parcours ou série auquel appartient la cible.
  courseId?: string;

  // Configuration générale de la cible numérotée.
  targetConfigurationId?: string;

  createdAt: string;
  updatedAt?: string;
};