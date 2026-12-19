export type ActivityTarget = {
  id: string;

  activityId: string;

  // Numéro ou identifiant de la cible dans l'activité.
  number: string;

  // Type de cible : animal 3D, blason papier, etc.
  targetTypeId: string;

  // Parcours ou série auquel appartient la cible.
  courseId?: string;

  // Configuration de la cible et de ses zones de score.
  targetConfigurationId?: string;

  createdAt: string;
  updatedAt?: string;
};
