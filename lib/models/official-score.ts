/** Résultat officiel consolidé. Il reste distinct des saisies ScoreSheet. */
export type OfficialScoreStatus = "received" | "verified" | "validated" | "disputed" | "corrected";

export type OfficialScore = {
  id: string;
  /** Unique participant + parcours key, assigned by the service. */
  participantCourseKey: string;
  activityId: string;
  courseId: string;
  activityParticipantId: string;
  archerProfileId?: string;
  archerIdentity: { firstName: string; lastName: string; birthDate?: string };
  /** Copie des données de club et de licence déclarées à l'inscription. */
  competitionRegistrationSnapshot?: import("./activity-participant").CompetitionRegistrationSnapshot;
  courseSnapshotId: string;
  rulesetSnapshotId: string;
  shootingFormatId: string;
  scoringCategoryId: string;
  sourceScoreSheetIds: string[];
  sourceMethod?: "digital_double" | "manual_paper";
  sourceManualScoreSheetId?: string;
  sourceManualRowId?: string;
  pelotonId?: string;
  sportingScore: number;
  officialScore: number;
  spotCount: number;
  status: OfficialScoreStatus;
  /** État antérieur au premier litige encore ouvert. */
  statusBeforeDispute?: Exclude<OfficialScoreStatus, "disputed">;
  pendingResolution?: {
    method: "joint_marker_revision" | "organizer_correction";
    score: number;
    spotCount: number;
    sourceScoreSheetIds: string[];
    disputeIds: string[];
    reason?: string;
    proposedByPersonId?: string;
    proposedAt: string;
  };
  activeCorrectionRoundId?: string;
  firstReceivedAt: string;
  receivedByPersonId: string;
  validatedAt?: string;
  validatedByPersonId?: string;
  createdAt: string;
  updatedAt?: string;
};

/** Trace append-only de chaque présentation d'une saisie à l'organisateur. */
export type ScoreSheetReceipt = {
  id: string;
  requestId: string;
  officialScoreId: string;
  scoreSheetId: string;
  receivedByPersonId: string;
  submittedByPersonId?: string;
  markingRole?: "single" | "marker" | "countermarker";
  sportingScore: number;
  spotCount: number;
  disposition: "first_received" | "identical_repeat" | "divergent" | "revision_submitted" | "revision_concordant";
  receivedAt: string;
};

/** Local outbox event. It records intended recipients; it does not claim delivery. */
export type ScoreWorkflowNotification = {
  id: string;
  officialScoreId: string;
  disputeId?: string;
  scoreSheetId?: string;
  recipientPersonId: string;
  type: "divergence_opened" | "revision_requested" | "revision_received" | "revision_divergent" | "submitted_to_organizer" | "manual_submitted" | "final_validated" | "organizer_decision";
  activityId?: string;
  activityParticipantId?: string;
  courseId?: string;
  pelotonId?: string;
  manualScoreSheetId?: string;
  scoreSheetIds?: string[];
  processingStatus?: "pending" | "processed";
  payload: { score?: number; spotCount?: number; previousScore?: number; previousSpotCount?: number; reason?: string; message?: string };
  createdAt: string;
};

/** Décision append-only de l'organisateur sur une ou plusieurs réceptions divergentes. */
export type ScoreSheetReceiptResolution = {
  id: string;
  officialScoreId: string;
  divergentReceiptIds: string[];
  selectedReceiptId: string;
  selectedScoreSheetId: string;
  selectedSportingScore: number;
  selectedSpotCount: number;
  method?: "joint_marker_revision" | "organizer_correction";
  selectedOfficialScore?: number;
  selectedOfficialSpotCount?: number;
  reason: string;
  resolvedByPersonId: string;
  resolvedAt: string;
};
