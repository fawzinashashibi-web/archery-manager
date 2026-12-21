export type CompetitionScoreCorrectionField =
  | "officialScore"
  | "spotCount"
  | "hitZoneId"
  | "result"
  | "targetId"
  | "targetComponentId"
  | "targetPositionId";

export type CompetitionScoreCorrection = {
  id: string;

  /** Résultat officiel distinct des feuilles de saisie indépendantes. */
  officialScoreId: string;

  // Feuille de score concernée.
  scoreSheetId?: string;

  // Flèche concernée.
  shotRecordId?: string;

  // Champ corrigé.
  field: CompetitionScoreCorrectionField;

  // Valeur avant et après correction.
  // null permet de représenter une valeur absente.
  previousValue: string | null;
  newValue: string | null;

  /** Valeurs de résultat conservées explicitement pour audit métier. */
  previousSportingScore?: number;
  previousOfficialScore?: number;
  newOfficialScore?: number;
  previousSpotCount?: number;
  newSpotCount?: number;

  // Justification obligatoire de la correction.
  reason: string;

  // Personne ayant effectué la correction.
  correctedByPersonId: string;

  // Date et heure de la correction (ISO 8601).
  correctedAt: string;

  createdAt: string;
};
