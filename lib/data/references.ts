import type {
  Federation,
  Organization,
} from "@/lib/models";
import type { Group } from "@/lib/models";
export const federations: Federation[] = [
  {
    id: "fed-ffta",
    name: "Fédération Française de Tir à l'Arc",
    countryCode: "FR",
    abbreviation: "FFTA",
    website: "https://www.ffta.fr",
    isActive: true,
    createdAt: "2026-12-17",
  },
  {
    id: "fed-fftl",
    name: "Fédération Française de Tir Libre",
    countryCode: "FR",
    abbreviation: "FFTL",
    website: "https://www.fftl.fr",
    isActive: true,
    createdAt: "2026-12-17",
  },
];

export const organizations: Organization[] = [
  {
    id: "org-vincennes",
    name: "Les Archers du Bois de Vincennes",
    shortName: "Archers de Vincennes",
    city: "Vincennes",
    countryCode: "FR",
    organizationType: "compagnie_arc",
    legalStatus: "association",
    isActive: true,
    createdAt: "2026-12-17",
  },
  {
    id: "org-saint-mande",
    name: "Compagnie d’Arc de Saint-Mandé",
    shortName: "Saint-Mandé",
    city: "Saint-Mandé",
    countryCode: "FR",
    organizationType: "compagnie_arc",
    legalStatus: "association",
    isActive: true,
    createdAt: "2026-12-17",
  },
];

export const groups: Group[] = [
  {
    id: "grp_competition",
    organizationId: "org-vincennes",
    name: "Compétition",
    level: "Performance",
    isActive: true,
    createdAt: "2026-12-17",
  },
  {
    id: "grp_loisir",
    organizationId: "org-vincennes",
    name: "Loisir adultes",
    level: "Loisir",
    isActive: true,
    createdAt: "2026-12-17",
  },
  {
    id: "grp_ecole",
    organizationId: "org-vincennes",
    name: "École de tir",
    level: "Formation",
    isActive: true,
    createdAt: "2026-12-17",
  },
  {
    id: "grp_sm_adultes",
    organizationId: "org-saint-mande",
    name: "Adultes",
    level: "Loisir",
    isActive: true,
    createdAt: "2026-12-17",
  },
  {
    id: "grp_sm_jeunes",
    organizationId: "org-saint-mande",
    name: "Jeunes",
    level: "Formation",
    isActive: true,
    createdAt: "2026-12-17",
  },
];
