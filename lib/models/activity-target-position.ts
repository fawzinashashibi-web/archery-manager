/** Voie de score distincte ; le modèle historique conserve le nom « position ». */
export type ActivityTargetPosition = {
  id: string;

  // Cible numérotée concernée.
  activityTargetId: string;

  // Ordre de cette voie de comptabilisation dans la séquence de score.
  order: number;

  // Identifiant de voie : A, B, C, 1, 2, etc. Ce n'est pas un pas de tir.
  code: string;

  name?: string;

  description?: string;

  createdAt: string;
  updatedAt?: string;
};
