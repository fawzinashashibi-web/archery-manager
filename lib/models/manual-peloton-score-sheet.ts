export type ManualPelotonScoreSheetStatus = "draft" | "awaiting_confirmations" | "submitted" | "disputed";

export type ManualScoreEntry = {
  id: string;
  targetId: string;
  targetPositionId?: string;
  shotNumber: number;
  result: "hit" | "miss" | "not_shot";
  hitZoneId?: string;
  isSpot?: boolean;
  /** Transcribed arrow value; not calculated until the scoring engine is available. */
  points?: number;
};

import type { CompetitionRegistrationSnapshot } from "./activity-participant";

export type ManualPelotonScoreRow = {
  id: string;
  activityParticipantId: string;
  archerProfileId?: string;
  archerIdentity: { firstName: string; lastName: string; birthDate?: string };
  /** Données d'inscription figées, identiques à celles de la feuille officielle. */
  competitionRegistrationSnapshot?: CompetitionRegistrationSnapshot;
  scoreTotal?: number;
  spotCount?: number;
  entries: ManualScoreEntry[];
};

export type ManualMarkerConfirmation = {
  displayName: string;
  identityReference: string;
  confirmedAt?: string;
  confirmationMethod?: "onsite_identity" | "paper_signature";
};

/** One common paper source, transcribed by an organizer for the whole peloton. */
export type ManualPelotonScoreSheet = {
  id: string;
  entryKey: string;
  activityId: string;
  pelotonId: string;
  courseId: string;
  courseSnapshotId: string;
  rulesetSnapshotId: string;
  shootingFormatId: string;
  scoringCategoryId: string;
  status: ManualPelotonScoreSheetStatus;
  marker: ManualMarkerConfirmation;
  countermarker: ManualMarkerConfirmation;
  operatorPersonId: string;
  validatorPersonId: string;
  paperReference?: string;
  mediaAssetId?: string;
  rows: ManualPelotonScoreRow[];
  submittedAt?: string;
  createdAt: string;
  updatedAt?: string;
};
