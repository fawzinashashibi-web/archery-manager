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

  // Nombre final de cibles confirmé par le marqueur pour un parcours Open collectif.
  validatedTargetCount?: number;
  targetCountValidatedAt?: string;

  // Règlement sportif applicable à ce parcours.
  rulesetId?: string;
  rulesetVersion?: string;

  // Distingue un règlement amical d'un règlement fédéral, indépendamment
  // du référentiel de barème utilisé par le format de tir sélectionné.
  regulationType?: "federation" | "friendly";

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
