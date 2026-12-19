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

export type Activity = {
  id: string;

  // Organisation à laquelle l'activité est rattachée.
  // Facultatif pour un entraînement individuel indépendant.
  organizationId?: string;

  title: string;
  type: ActivityType;
  status: ActivityStatus;

  description?: string;
  location?: string;

  // Dates au format ISO 8601.
  startsAt: string;
  endsAt?: string;

  // Référentiel sportif utilisé pour l'activité.
  rulesetId?: string;
  rulesetVersion?: string;

  // La saisie des scores peut être désactivée.
  scoringEnabled?: boolean;

  createdAt: string;
  updatedAt?: string;
};
