export type PelotonRole =
  | "captain"
  | "marker"
  | "counter_marker";

export type PelotonRoleAssignment = {
  id: string;

  pelotonId: string;
  activityParticipantId: string;

  role: PelotonRole;

  // Période pendant laquelle la personne exerce ce rôle.
  assignedAt: string;
  endedAt?: string;

  // Personne ayant effectué la désignation.
  assignedByPersonId?: string;

  // Motif éventuel d'un remplacement.
  changeReason?: string;

  createdAt: string;
  updatedAt?: string;
};
