export type CompetitionScoreDisputeStatus =
  | "open"
  | "under_review"
  | "resolved"
  | "rejected"
  | "withdrawn";

export type CompetitionScoreDispute = {
  id: string;

  /** Une contestation vise le résultat officiel consolidé. */
  officialScoreId: string;
  previousOfficialStatus?: "received" | "verified" | "validated" | "corrected" | "disputed";
  resolutionMethod?: "joint_marker_revision" | "organizer_correction";
  correctionRoundId?: string;

  // Feuille de score faisant l'objet de la contestation.
  scoreSheetId?: string;

  // Flèche concernée, si la contestation porte sur un tir précis.
  shotRecordId?: string;

  // Personne qui dépose la contestation.
  filedByPersonId: string;

  // Motif détaillé de la contestation.
  reason: string;

  // État de traitement de la contestation.
  status: CompetitionScoreDisputeStatus;

  // Personne chargée du traitement, si elle est désignée.
  assignedToPersonId?: string;

  // Décision et explication de l'organisateur.
  decision?: string;

  // Personne ayant rendu la décision.
  resolvedByPersonId?: string;

  // Dates au format ISO 8601.
  filedAt: string;
  resolvedAt?: string;

  createdAt: string;
  updatedAt?: string;
};

export type CompetitionScoreDisputeEvent = {
  id: string;
  disputeId: string;
  officialScoreId: string;
  fromStatus?: CompetitionScoreDisputeStatus;
  toStatus: CompetitionScoreDisputeStatus;
  actorPersonId: string;
  note?: string;
  occurredAt: string;
};
