
export type ScoreSheetStatus =
  | "in_progress"
  | "completed"
  | "submitted"
  | "verified"
  | "validated"
  | "disputed"
  | "corrected";

/**
 * Identité déclarée de l'archer.
 *
 * Utilisée notamment lorsqu'une feuille est créée pour un visiteur
 * qui ne possède pas encore de profil dans la base.
 *
 * Elle peut également servir de photographie de l'identité au moment
 * de la création de la feuille.
 */
export type ScoreSheetArcherIdentity = {
  firstName: string;
  lastName: string;
  birthDate?: string;
};

export type ScoreSheet = {
  id: string;

  // Activité concernée
  activityId: string;

  // Parcours auquel correspond cette feuille
  courseId: string;

  // Archer concerné, si la feuille est rattachée à un profil existant
  archerProfileId?: string;

  // Identité déclarée ou conservée sur la feuille
  // À renseigner obligatoirement pour une feuille temporaire
  archerIdentity?: ScoreSheetArcherIdentity;

  // Participation de l'archer à l'activité, si elle existe
  activityParticipantId?: string;

  // Peloton éventuel
  pelotonId?: string;

  // État de la feuille
  status: ScoreSheetStatus;

  // Personne ayant enregistré les scores
  recordedByPersonId?: string;

  // Dates de suivi
  createdAt: string;
  updatedAt?: string;
  submittedAt?: string;
  verifiedAt?: string;
  validatedAt?: string;
};
