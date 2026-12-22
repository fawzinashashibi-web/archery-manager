export type ActivityCourse = {
  id: string;

  activityId: string;

  name: string;
  description?: string;

  // Ordre du parcours dans l'activité.
  order: number;

  // Mode de parcours : nombre fixé à l’avance ou parcours Open évolutif.
  targetMode?: "fixed" | "open";

  // Nombre de cibles prévu pour un parcours fixe.
  targetCount?: number;

  /** @deprecated Anciennes données conservées pour compatibilité ; le mode libre ne demande plus de validation du nombre final. */
  validatedTargetCount?: number;
  /** @deprecated Anciennes données conservées pour compatibilité. */
  targetCountValidatedAt?: string;

  // Règlement sportif applicable à ce parcours.
  rulesetId?: string;
  rulesetVersion?: string;

  // Instantané immuable du règlement associé à ce parcours.
  rulesetSnapshotId?: string;

  // Instantané immuable de la configuration complète du parcours.
  configurationSnapshotId?: string;

  // Validation explicite de la saisie des cibles avant utilisation du parcours.
  targetsValidatedAt?: string;

  // Format de tir utilisé sur ce parcours.
  shootingFormatId?: string;

  scoringCategoryId?: string;

  createdAt: string;
  updatedAt?: string;
};
