export type ActivityCourse = {
  id: string;

  activityId: string;

  name: string;
  description?: string;

  // Ordre du parcours dans l'activité.
  order: number;

  // Nombre de cibles prévues, si connu.
  targetCount?: number;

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
