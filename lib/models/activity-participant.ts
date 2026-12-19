export type ActivityParticipantStatus =
  | "registered"
  | "present"
  | "withdrawn"
  | "completed";

export type ActivityParticipant = {
  id: string;

  activityId: string;
  archerProfileId: string;

  status: ActivityParticipantStatus;

  // Présence effective, utile pour les arrivées et départs en cours d'activité.
  arrivedAt?: string;
  leftAt?: string;

  // Catégorie déclarée par l'archer pour cette activité.
  declaredCategoryId?: string;

  // Catégorie retenue après vérification éventuelle.
  confirmedCategoryId?: string;

  createdAt: string;
  updatedAt?: string;
};
