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
