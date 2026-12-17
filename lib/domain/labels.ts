import type {
  BowType,
  Category,
  CompetitionStatus,
  Discipline,
  Handedness,
  RegistrationStatus,
} from "@/lib/domain/types";

export const bowLabels: Record<BowType, string> = {
  classique: "Arc classique",
  poulie: "Arc à poulies",
  barebow: "Barebow",
  arc_nu: "Arc nu",
};

export const disciplineLabels: Record<Discipline, string> = {
  salle: "Salle",
  exterieur: "Extérieur",
  campagne: "Campagne",
  "3d": "3D",
  beursault: "Beursault",
};

export const categoryLabels: Record<Category, string> = {
  U11: "U11",
  U13: "U13",
  U15: "U15",
  U18: "U18",
  U21: "U21",
  S1: "Senior 1",
  S2: "Senior 2",
  S3: "Senior 3",
  V1: "Vétéran 1",
  V2: "Vétéran 2",
  V3: "Vétéran 3",
};

export const handednessLabels: Record<Handedness, string> = {
  droite: "Main droite",
  gauche: "Main gauche",
};

type Tone = "neutral" | "positive" | "warning";

export function competitionStatus(status: CompetitionStatus): {
  label: string;
  tone: Tone;
} {
  switch (status) {
    case "a_venir":
      return { label: "À venir", tone: "neutral" };
    case "inscriptions":
      return { label: "Inscriptions ouvertes", tone: "warning" };
    case "saisie":
      return { label: "Scores saisis", tone: "warning" };
    case "publiee":
      return { label: "Publiée", tone: "positive" };
  }
}

export function attendanceLabel(status: CompetitionStatus, count: number) {
  if (count === 0) {
    return "Effectif à confirmer";
  }
  if (status === "inscriptions") {
    return `${count} inscrits`;
  }
  return `${count} participants`;
}

export function registrationStatus(status: RegistrationStatus): {
  label: string;
  tone: Tone;
} {
  switch (status) {
    case "confirmee":
      return { label: "Confirmée", tone: "positive" };
    case "en_attente":
      return { label: "En attente", tone: "warning" };
    case "annulee":
      return { label: "Annulée", tone: "neutral" };
  }
}
