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

  // Validation finale du nombre de cibles effectivement tirées en mode Open.
  validatedTargetCount?: number;
  targetCountValidatedAt?: string;

  // Règlement sportif applicable à ce parcours.
  rulesetId?: string;
  rulesetVersion?: string;

  // Instantané immuable du règlement associé à ce parcours.
  rulesetSnapshotId?: string;

  // Instantané immuable de la configuration complète du parcours.
  configurationSnapshotId?: string;

  // Format de tir utilisé sur ce parcours.
  shootingFormatId?: string;

  scoringCategoryId?: string;

  createdAt: string;
  updatedAt?: string;
};
