export type ScoreSheetStatus =
  | "in_progress"
  | "completed"
  | "submitted"
  | "verified"
  | "validated"
  | "disputed"
  | "corrected";

export type ScoreSheet = {
  id: string;

  // Activité à laquelle appartient la fiche.
  activityId: string;

  // Archer concerné par les scores.
  archerProfileId: string;

  // Renseignés uniquement en cas d'entraînement ou de compétition en peloton.
  activityParticipantId?: string;
  pelotonId?: string;

  status: ScoreSheetStatus;

  // Personne ayant saisi les scores.
  recordedByPersonId?: string;

  createdAt: string;
  updatedAt?: string;

  // Dates utilisées principalement en compétition.
  submittedAt?: string;
  verifiedAt?: string;
  validatedAt?: string;
};
