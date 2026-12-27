/** Masquage d'un résultat et de ses feuilles dans le seul compte personnel de l'archer. */
export type ArcherCompetitionRecordRemoval = {
  id: string;
  archerProfileId: string;
  officialScoreId: string;
  activityId: string;
  sourceScoreSheetIds: string[];
  removedSourceScoreSheetIds: string[];
  resultRemovedAt?: string;
  removedAt: string;
};
