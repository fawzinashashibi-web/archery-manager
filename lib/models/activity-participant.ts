export type ActivityParticipantStatus =
  | "registered"
  | "present"
  | "withdrawn"
  | "completed";

/**
 * Identité déclarée d'un visiteur participant à une activité sans profil
 * ArcherProfile permanent dans Archery Manager.
 */
/**
 * Instantané immuable de l'identité d'un participant au moment de son
 * inscription à une activité. Il permet de préserver l'historique même si
 * la fiche personnelle de l'archer est modifiée ultérieurement.
 */
export type ActivityParticipantIdentitySnapshot = {
  firstName: string;
  lastName: string;
  birthDate?: string;
  email?: string;
  phone?: string;
};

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

/**
 * Données déclarées à l'inscription d'une compétition. Le nom du club est
 * copié afin que l'en-tête reste stable même si l'organisation est renommée.
 */
export type CompetitionRegistrationSnapshot = {
  organizationId: string;
  organizationName: string;
  licenseNumber: string;
  recordedAt: string;
  lastUpdatedAt?: string;
  lastUpdatedByPersonId?: string;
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

  // Copie de l'identité au moment de la participation. Facultative pour
  // conserver la compatibilité des enregistrements historiques antérieurs.
  identitySnapshot?: ActivityParticipantIdentitySnapshot;

  // Présent uniquement pour une inscription en compétition ; figé au départ.
  competitionRegistrationSnapshot?: CompetitionRegistrationSnapshot;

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
