export type ActivityTargetPosition = {
  id: string;

  // Cible numérotée concernée.
  activityTargetId: string;

  // Ordre de la position dans la séquence de tir.
  order: number;

  // Identifiant ou nom affiché : A, B, C, 1, 2, etc.
  code: string;

  name?: string;

  description?: string;

  createdAt: string;
  updatedAt?: string;
};
