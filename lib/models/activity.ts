export type ActivityType =
  | "individual_training"
  | "collective_training"
  | "open_training"
  | "competition"
  | "friendly_competition";

export type ActivityStatus =
  | "planned"
  | "open"
  | "in_progress"
  | "completed"
  | "cancelled";

/** Une clôture d’entraînement et sa réouverture éventuelle. */
export type ActivityClosureRecord = {
  /** Absent uniquement pour une clôture antérieure à l’historisation. */
  completedAt?: string;
  reopenedAt?: string;
};

export type Activity = {
  id: string;

  // Organisation à laquelle l'activité est rattachée.
  // Facultatif pour un entraînement individuel indépendant.
  organizationId?: string;

  /** Logo propre à l'événement, fourni par l'organisateur (prioritaire sur le logo de l'organisation). */
  organizerLogoMediaAssetId?: string;

  title: string;
  type: ActivityType;
  status: ActivityStatus;

  description?: string;
  location?: string;

  // Dates au format ISO 8601.
  startsAt: string;
  endsAt?: string;

  // La saisie des scores peut être désactivée.
  scoringEnabled?: boolean;

  // Historique append-only des clôtures et réouvertures d’entraînement.
  closureHistory?: ActivityClosureRecord[];

  createdAt: string;
  updatedAt?: string;
};
