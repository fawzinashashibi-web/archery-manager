export type PelotonStatus =
  | "active"
  | "completed"
  | "dissolved";

export type Peloton = {
  id: string;

  // Activité à laquelle appartient le peloton.
  activityId: string;

  // Nom ou numéro du peloton.
  name: string;

  description?: string;

  status: PelotonStatus;

  /** Competition score entry method for this peloton. Missing on legacy rows. */
  scoreEntryMode?: "digital_double" | "manual_paper";

  createdAt: string;
  updatedAt?: string;
};
