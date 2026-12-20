export type ActivityParticipantStatus =
  | "registered"
  | "present"
  | "withdrawn"
  | "completed";

/**
 * Identité déclarée d'un visiteur participant à une activité sans profil
 * ArcherProfile permanent dans Archery Manager.
 */
export type ActivityParticipantVisitorIdentity = {
  firstName: string;
  lastName: string;
  birthDate?: string;
  email?: string;
  phone?: string;
};

type ActivityParticipantBase = {
  id: string;
  activityId: string;
  status: ActivityParticipantStatus;

  // Horodatage d’arrivée éventuel, notamment pour le contrôle d’accueil.
  // Aucun horodatage de départ/retour n’est enregistré.
  arrivedAt?: string;

  // Catégorie déclarée et, le cas échéant, catégorie retenue pour l'activité.
  declaredCategoryId?: string;
  confirmedCategoryId?: string;

  createdAt: string;
  updatedAt?: string;
};

/**
 * Participant d'une activité.
 * Un participant doit être rattaché à un profil existant ou posséder une
 * identité visiteur ; un profil existant peut également conserver un instantané
 * d'identité pour l'activité.
 */
export type ActivityParticipant = ActivityParticipantBase &
  (
    | {
        archerProfileId: string;
        visitorIdentity?: ActivityParticipantVisitorIdentity;
      }
    | {
        archerProfileId?: undefined;
        visitorIdentity: ActivityParticipantVisitorIdentity;
      }
  );
