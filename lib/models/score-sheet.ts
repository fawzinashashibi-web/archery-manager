import type { CompetitionRegistrationSnapshot } from "@/lib/models/activity-participant";

export type ScoreSheetStatus =
  | "in_progress"
  | "completed"
  | "incomplete"
  // États conservés pour les feuilles de compétition des versions futures.
  | "submitted"
  | "verified"
  | "validated"
  | "disputed"
  | "corrected";

/** Rôle d'une saisie indépendante. L'official result est un autre modèle. */
export type ScoreSheetMarkingRole = "single" | "marker" | "countermarker";

/** Identité figée sur la feuille, notamment pour un visiteur sans profil. */
export type ScoreSheetArcherIdentity = {
  firstName: string;
  lastName: string;
  birthDate?: string;
};

type ScoreSheetBase = {
  id: string;

  activityId: string;
  courseId: string;
  activityParticipantId?: string;

  /** Saisies de flèches indépendantes ; jamais le résultat officiel consolidé. */
  kind?: "entry";
  markingRole?: ScoreSheetMarkingRole;
  counterpartScoreSheetId?: string;
  /** Append-only revision lineage for a jointly corrected dispute round. */
  revisionOfScoreSheetId?: string;
  /** Stable initial sheet for this marker's revision chain. */
  revisionRootScoreSheetId?: string;
  /** Immediate preceding revision; absent where legacy history cannot prove it. */
  previousRevisionScoreSheetId?: string;
  correctionRoundId?: string;
  resolutionDisputeId?: string;
  revisionNumber?: number;
  /** Clé unique assignée par le service aux nouvelles feuilles. */
  entryKey?: string;
  scoreTotal?: number;
  spotCount?: number;
  /** Number of distinct targets with at least one arrow actually shot (not marked not_shot). */
  targetsShot?: number;
  /** Number of arrows actually shot; explicitly unshot arrows are excluded. */
  arrowsShot?: number;
  /** Target IDs explicitly checked and validated by the marker. */
  validatedTargetIds?: string[];

  /** @deprecated Anciennes données conservées pour compatibilité ; le nombre de cibles est désormais celui du parcours. */
  validatedTargetCount?: number;

  /** Club et numéro de licence déclarés à l'inscription, figés sur la feuille. */
  competitionRegistrationSnapshot?: CompetitionRegistrationSnapshot;

  // Références de calcul figées pour cette feuille.
  rulesetSnapshotId?: string;
  courseSnapshotId?: string;
  shootingFormatId?: string;
  scoringCategoryId?: string;

  // Peloton réservé aux usages compétition futurs.
  pelotonId?: string;

  status: ScoreSheetStatus;

  // Personne ayant saisi les résultats. Aucune signature n'est requise
  // pour les feuilles d'entraînement.
  recordedByPersonId?: string;

  createdAt: string;
  updatedAt?: string;
  completedAt?: string;
  incompleteAt?: string;

  // Horodatages conservés pour le cycle compétition futur.
  submittedAt?: string;
  verifiedAt?: string;
  validatedAt?: string;
  submittedByPersonId?: string;
  receivedAt?: string;
};

/**
 * Une feuille référence un profil enregistré ou conserve une identité déclarée.
 * Un profil existant peut en plus garder un instantané de son identité à la date
 * de l'entraînement.
 */
export type ScoreSheet = ScoreSheetBase &
  (
    | {
        archerProfileId: string;
        archerIdentity?: ScoreSheetArcherIdentity;
      }
    | {
        archerProfileId?: undefined;
        archerIdentity: ScoreSheetArcherIdentity;
      }
  );
