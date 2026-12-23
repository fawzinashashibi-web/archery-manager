import type { ArcherProfile, Person } from "@/lib/models";
import { getAllRecords } from "@/lib/data/repository";

export type AvailableArcher = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  email?: string;
  phone?: string;
  photo?: string;
  recordStatus?: "complete" | "provisional";
};

export const ARCHER_DIRECTORY_CHANGED_EVENT = "archery-manager:archers-changed";

/**
 * Notifie les écrans qui proposent un choix d'archer qu'une fiche vient
 * d'être créée, modifiée ou archivée. L'événement storage couvre les autres
 * onglets ; cet événement couvre les changements dans l'onglet courant.
 */
export function notifyArcherDirectoryChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ARCHER_DIRECTORY_CHANGED_EVENT));
  }
}

function normalizeLocalArcher(value: unknown): AvailableArcher | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const item = value as Record<string, unknown>;
  const id = typeof item.id === "string" ? item.id.trim() : "";
  const firstName = typeof item.firstName === "string" ? item.firstName.trim() : "";
  const lastName = typeof item.lastName === "string" ? item.lastName.trim() : "";
  if (!id || !firstName || !lastName) return undefined;
  const status = typeof item.status === "string" ? item.status.toLowerCase() : "";
  if (["archived", "inactive", "archivé", "inactif"].includes(status)) return undefined;
  return {
    id,
    firstName,
    lastName,
    birthDate: typeof item.birthDate === "string" ? item.birthDate : undefined,
    email: typeof item.email === "string" ? item.email : undefined,
    phone: typeof item.phone === "string" ? item.phone : undefined,
    photo: typeof item.photo === "string" ? item.photo : undefined,
    recordStatus: item.recordStatus === "provisional" ? "provisional" : "complete",
  };
}

function sortArchers(items: AvailableArcher[]): AvailableArcher[] {
  return items.sort((a, b) =>
    `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`, "fr"),
  );
}

/**
 * Annuaire actif partagé par les différents modules de l'application.
 * Les fiches historiques encore stockées dans localStorage sont fusionnées
 * avec les profils IndexedDB ; un identifiant n'apparaît qu'une seule fois.
 */
export async function listActiveArchers(): Promise<AvailableArcher[]> {
  const merged = new Map<string, AvailableArcher>();

  if (typeof window !== "undefined") {
    const raw = window.localStorage.getItem("archers");
    if (raw) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        throw new Error("L'annuaire des archers contient des données illisibles.", { cause: error });
      }
      if (!Array.isArray(parsed)) {
        throw new Error("L'annuaire des archers n'a pas le format attendu.");
      }
      for (const value of parsed) {
        const archer = normalizeLocalArcher(value);
        if (archer) merged.set(archer.id, archer);
      }
    }
  }

  const [profiles, people] = await Promise.all([
    getAllRecords("archerProfiles"),
    getAllRecords("people"),
  ]);
  const peopleById = new Map((people as Person[]).map((person) => [person.id, person]));

  for (const profile of profiles as ArcherProfile[]) {
    if (profile.status !== "active" || merged.has(profile.id)) continue;
    const person = peopleById.get(profile.personId);
    if (!person) continue;
    merged.set(profile.id, {
      id: profile.id,
      firstName: person.firstName,
      lastName: person.lastName,
      birthDate: person.birthDate,
      email: person.email,
      phone: person.phone,
      photo: person.photo,
      recordStatus: "complete",
    });
  }

  return sortArchers(Array.from(merged.values()));
}
