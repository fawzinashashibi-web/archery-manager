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

  createdAt: string;
  updatedAt?: string;
};
