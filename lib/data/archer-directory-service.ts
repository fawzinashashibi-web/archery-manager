import type { ArcherProfile, License, Membership, Organization, Person } from "@/lib/models";
import { ensureOrganizationDataReady } from "@/lib/data/organization-service";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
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


export type SaveArcherDirectoryInput = {
  id: string;
  personHistoryId?: string;
  firstName: string;
  lastName: string;
  birthDate?: string;
  sex?: string;
  email?: string;
  phone?: string;
  photo?: string;
  memberships?: Array<{
    id?: string;
    organizationId: string;
    licenses?: Array<{
      id?: string;
      federationId: string;
      number: string;
    }>;
  }>;
};

/**
 * Synchronise une fiche de l'annuaire historique avec les entités métier
 * IndexedDB. Les modules Activités et Compétitions peuvent ainsi exploiter
 * les mêmes affiliations et licences que la fiche Archer.
 */
export async function saveArcherDirectoryRecord(input: SaveArcherDirectoryInput): Promise<void> {
  const id = input.id.trim();
  const firstName = input.firstName.trim();
  const lastName = input.lastName.trim();
  if (!id || !firstName || !lastName) throw new Error("L'identifiant, le prénom et le nom de l'archer sont obligatoires.");

  await ensureOrganizationDataReady();
  const now = new Date().toISOString();
  await withAppTransaction(["people", "archerProfiles", "memberships", "licenses", "organizations"], "readwrite", async (tx) => {
    const peopleStore = tx.objectStore("people");
    const profilesStore = tx.objectStore("archerProfiles");
    const membershipsStore = tx.objectStore("memberships");
    const licensesStore = tx.objectStore("licenses");

    const currentProfile = await requestToPromise(profilesStore.get(id)) as ArcherProfile | undefined;
    const personId = input.personHistoryId?.trim() || currentProfile?.personId || id;
    const currentPerson = await requestToPromise(peopleStore.get(personId)) as Person | undefined;
    const person: Person = {
      id: personId,
      firstName,
      lastName,
      birthDate: input.birthDate || undefined,
      sex: input.sex || undefined,
      email: input.email?.trim() || undefined,
      phone: input.phone?.trim() || undefined,
      photo: input.photo || undefined,
      createdAt: currentPerson?.createdAt || now,
      updatedAt: now,
    };
    await requestToPromise(peopleStore.put(person));
    const profile: ArcherProfile = {
      id,
      personId,
      status: "active",
      createdAt: currentProfile?.createdAt || now,
      updatedAt: now,
    };
    await requestToPromise(profilesStore.put(profile));

    const oldMemberships = await requestToPromise(membershipsStore.index("archerProfileId").getAll(id)) as Membership[];
    for (const membership of oldMemberships) {
      const oldLicenses = await requestToPromise(licensesStore.index("membershipId").getAll(membership.id)) as License[];
      for (const license of oldLicenses) await requestToPromise(licensesStore.delete(license.id));
      await requestToPromise(membershipsStore.delete(membership.id));
    }

    for (const item of input.memberships ?? []) {
      const organizationId = item.organizationId.trim();
      if (!organizationId) throw new Error("Chaque affiliation doit être rattachée à une organisation.");
      const organization = await requestToPromise(tx.objectStore("organizations").get(organizationId)) as Organization | undefined;
      if (!organization || !organization.isActive) throw new Error("Une organisation sélectionnée est introuvable ou inactive.");
      const membershipId = item.id?.trim() || crypto.randomUUID();
      const membership: Membership = {
        id: membershipId,
        archerProfileId: id,
        organizationId,
        status: "active",
        createdAt: now,
        updatedAt: now,
      };
      await requestToPromise(membershipsStore.put(membership));

      for (const licenseInput of item.licenses ?? []) {
        const federationId = licenseInput.federationId.trim();
        const number = licenseInput.number.trim();
        if (!federationId || !number) throw new Error("Chaque licence doit comporter une fédération et un numéro.");
        const license: License = {
          id: licenseInput.id?.trim() || crypto.randomUUID(),
          membershipId,
          federationId,
          number,
          status: "active",
          createdAt: now,
          updatedAt: now,
        };
        await requestToPromise(licensesStore.put(license));
      }
    }
  });
}

/** Désactive un archer archivé et clôt ses affiliations/licences dans l'annuaire métier. */
export async function archiveArcherDirectoryRecord(archerProfileId: string): Promise<void> {
  if (!archerProfileId.trim()) throw new Error("L'identifiant de l'archer est obligatoire.");
  const now = new Date().toISOString();
  const today = (() => {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  })();
  await withAppTransaction(["archerProfiles", "memberships", "licenses"], "readwrite", async (tx) => {
    const profilesStore = tx.objectStore("archerProfiles");
    const profile = await requestToPromise(profilesStore.get(archerProfileId)) as ArcherProfile | undefined;
    if (profile) await requestToPromise(profilesStore.put({ ...profile, status: "inactive", updatedAt: now }));

    const membershipsStore = tx.objectStore("memberships");
    const memberships = await requestToPromise(membershipsStore.index("archerProfileId").getAll(archerProfileId)) as Membership[];
    const licensesStore = tx.objectStore("licenses");
    for (const membership of memberships) {
      await requestToPromise(membershipsStore.put({
        ...membership,
        status: "ended",
        endDate: membership.endDate || today,
        updatedAt: now,
      }));
      const licenses = await requestToPromise(licensesStore.index("membershipId").getAll(membership.id)) as License[];
      for (const license of licenses) {
        await requestToPromise(licensesStore.put({
          ...license,
          status: "expired",
          endDate: license.endDate || today,
          updatedAt: now,
        }));
      }
    }
  });
}
