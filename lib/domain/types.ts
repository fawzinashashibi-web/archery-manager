/**
 * Modèle métier de l'application.
 * Ces types correspondent aux futures tables PostgreSQL :
 * clubs, groups, archers, training_sessions, club_sessions,
 * competitions, results, registrations.
 */

export type BowType = "classique" | "poulie" | "barebow" | "arc_nu";

export type Discipline = "salle" | "exterieur" | "campagne" | "3d" | "beursault";

export type Category =
  | "U11"
  | "U13"
  | "U15"
  | "U18"
  | "U21"
  | "S1"
  | "S2"
  | "S3"
  | "V1"
  | "V2"
  | "V3";

export type Handedness = "droite" | "gauche";

export type CompetitionStatus = "a_venir" | "inscriptions" | "saisie" | "publiee";

export type RegistrationStatus = "en_attente" | "confirmee" | "annulee";

export type Club = {
  id: string;
  name: string;
  shortName: string;
  city: string;
};

export type Group = {
  id: string;
  clubId: string;
  name: string;
  level: string;
};

export type Archer = {
  id: string;
  firstName: string;
  lastName: string;
  licenseNumber: string;
  federation: string;
  clubId: string;
  groupId: string;
  category: Category;
  bowType: BowType;
  discipline: Discipline;
  handedness: Handedness;
};

export type TrainingSession = {
  id: string;
  archerId: string;
  date: string;
  label: string;
  discipline: Discipline;
  distanceMeters: number;
  arrowCount: number;
  score: number;
  maxScore: number;
  series?: [number, number];
};

export type ClubSession = {
  id: string;
  clubId: string;
  groupId: string;
  startsAt: string;
  title: string;
  location: string;
  discipline: Discipline;
  distanceMeters: number;
};

export type Competition = {
  id: string;
  name: string;
  date: string;
  location: string;
  discipline: Discipline;
  distanceMeters: number;
  status: CompetitionStatus;
  maxScore: number;
  participantCount: number;
};

export type Result = {
  id: string;
  competitionId: string;
  archerId: string;
  score: number;
  rank: number;
};

export type Registration = {
  id: string;
  competitionId: string;
  archerId: string;
  status: RegistrationStatus;
  createdAt: string;
};

export type LadderEntry = {
  archerId: string;
  score: number;
};

export type ViewerContext = {
  clubName: string;
  archerName: string;
  archerMeta: string;
  organizerMeta: string;
};
