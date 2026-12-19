export type ActivityCourse = {
  id: string;

  activityId: string;

  name: string;
  description?: string;

  // Ordre du parcours dans l'activité.
  order: number;

  // Nombre de cibles prévues, si connu.
  targetCount?: number;

  createdAt: string;
  updatedAt?: string;
};
