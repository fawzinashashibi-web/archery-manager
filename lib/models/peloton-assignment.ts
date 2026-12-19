export type PelotonAssignment = {
  id: string;

  activityId: string;
  pelotonId: string;
  activityParticipantId: string;

  // Début et fin de l'affectation dans ce peloton.
  assignedAt: string;
  leftAt?: string;

  // Personne ayant effectué ou validé l'affectation.
  assignedByPersonId?: string;

  // Motif éventuel du changement de peloton.
  changeReason?: string;

  createdAt: string;
  updatedAt?: string;
};
