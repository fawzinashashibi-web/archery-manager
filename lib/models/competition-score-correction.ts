export type CompetitionScoreCorrectionField =
  | "hitZoneId"
  | "result"
  | "targetId";

export type CompetitionScoreCorrection = {
  id: string;

  // Feuille de score concernée.
  scoreSheetId: string;

  // Flèche concernée.
  shotRecordId: string;

  // Champ corrigé.
  field: CompetitionScoreCorrectionField;

  // Valeur avant et après correction.
  // null permet de représenter une valeur absente.
  previousValue: string | null;
  newValue: string | null;

  // Justification obligatoire de la correction.
  reason: string;

  // Personne ayant effectué la correction.
  correctedByPersonId: string;

  // Date et heure de la correction (ISO 8601).
  correctedAt: string;

  createdAt: string;
};
