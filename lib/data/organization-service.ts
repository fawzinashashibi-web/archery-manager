import type { Organization, OrganizationFederationAffiliation } from "@/lib/models";
import { organizations as referenceOrganizations, federations } from "@/lib/data/references";
import { captureLegacyLocalStorageOnce, readCapturedLegacyValue } from "@/lib/data/legacy-migration";
import { requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import { getAllRecords, getRecordByKey, getRecordsByIndex } from "@/lib/data/repository";

const ORGANIZATION_MIGRATION_KEY = "organizations-indexed-db-v1";
let readinessPromise: Promise<void> | null = null;

/** Identifiant compatible avec les navigateurs mobiles ouverts en HTTP local. */
function createOrganizationId(): string {
  const cryptoApi = globalThis.crypto;
  if (typeof cryptoApi?.randomUUID === "function") return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== "function") {
    throw new Error("Ce navigateur ne permet pas de générer un identifiant sécurisé. Ouvrez l'application dans un navigateur à jour.");
  }
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}
async function readLegacyArray(key: "organizations" | "organizationFederationAffiliations"): Promise<unknown[]> {
  if (typeof window !== "undefined") {
    const raw = window.localStorage.getItem(key);
    if (raw !== null) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw) as unknown;
      } catch (error) {
        throw new Error(`Les anciennes données « ${key} » ne sont pas un JSON valide.`, { cause: error });
      }
      if (!Array.isArray(parsed)) throw new Error(`Les anciennes données « ${key} » ne contiennent pas une liste valide.`);
      return parsed;
    }
  }
  return readCapturedLegacyValue<unknown[]>(key, []);
}
function localCalendarDate(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function normalizeOrganization(value: unknown): Organization | undefined {
  if (!isRecord(value)) return undefined;
  const id = optionalText(value.id);
  const name = optionalText(value.name);
  const countryCode = optionalText(value.countryCode)?.toUpperCase();
  if (!id || !name || !countryCode || !/^[A-Z]{2}$/.test(countryCode)) return undefined;
  return {
    id, name, countryCode,
    shortName: optionalText(value.shortName),
    city: optionalText(value.city),
    organizationType: optionalText(value.organizationType) ?? "other",
    legalStatus: optionalText(value.legalStatus),
    description: optionalText(value.description),
    logoMediaAssetId: optionalText(value.logoMediaAssetId),
    isActive: value.isActive !== false,
    createdAt: optionalText(value.createdAt) ?? new Date().toISOString(),
    updatedAt: optionalText(value.updatedAt),
  };
}
function normalizeAffiliation(value: unknown): OrganizationFederationAffiliation | undefined {
  if (!isRecord(value)) return undefined;
  const id = optionalText(value.id);
  const organizationId = optionalText(value.organizationId);
  const federationId = optionalText(value.federationId);
  const status = value.status === "active" || value.status === "inactive" || value.status === "ended" ? value.status : undefined;
  if (!id || !organizationId || !federationId || !status) return undefined;
  return {
    id, organizationId, federationId, status,
    startDate: optionalText(value.startDate),
    endDate: optionalText(value.endDate),
    createdAt: optionalText(value.createdAt) ?? new Date().toISOString(),
    updatedAt: optionalText(value.updatedAt),
  };
}

export async function ensureOrganizationDataReady(): Promise<void> {
  if (typeof window === "undefined") throw new Error("Les organisations sont accessibles uniquement depuis le navigateur.");
  if (readinessPromise) return readinessPromise;
  const current = (async () => {
    await captureLegacyLocalStorageOnce();
    const [legacyOrganizations, legacyAffiliations] = await Promise.all([
      readLegacyArray("organizations"),
      readLegacyArray("organizationFederationAffiliations"),
    ]);
    await withAppTransaction(["organizations", "organizationFederationAffiliations", "metadata"], "readwrite", async (tx) => {
      const metadata = tx.objectStore("metadata");
      if (await requestToPromise(metadata.get(ORGANIZATION_MIGRATION_KEY))) return;
      const organizationStore = tx.objectStore("organizations");
      const affiliationStore = tx.objectStore("organizationFederationAffiliations");
      const existingOrganizations = await requestToPromise(organizationStore.getAll()) as Organization[];
      const existingAffiliations = await requestToPromise(affiliationStore.getAll()) as OrganizationFederationAffiliation[];
      const existingOrganizationIds = new Set(existingOrganizations.map((item) => item.id));
      const existingAffiliationIds = new Set(existingAffiliations.map((item) => item.id));

      // Références intégrées, puis données historiques : les personnalisations
      // historiques priment sur les valeurs de démonstration lors de la migration.
      const migrationOrganizations = new Map<string, Organization>();
      referenceOrganizations.forEach((item) => migrationOrganizations.set(item.id, item));
      legacyOrganizations.map(normalizeOrganization).filter((item): item is Organization => Boolean(item))
        .forEach((item) => migrationOrganizations.set(item.id, item));
      for (const item of migrationOrganizations.values()) {
        if (!existingOrganizationIds.has(item.id)) await requestToPromise(organizationStore.put(item));
      }

      const knownOrganizationIds = new Set([...existingOrganizationIds, ...migrationOrganizations.keys()]);
      const knownFederationIds = new Set(federations.map((item) => item.id));
      for (const item of legacyAffiliations.map(normalizeAffiliation).filter((value): value is OrganizationFederationAffiliation => Boolean(value))) {
        if (!existingAffiliationIds.has(item.id) && knownOrganizationIds.has(item.organizationId) && knownFederationIds.has(item.federationId)) {
          await requestToPromise(affiliationStore.put(item));
        }
      }
      await requestToPromise(metadata.put({ key: ORGANIZATION_MIGRATION_KEY, value: { migratedAt: new Date().toISOString() }, updatedAt: new Date().toISOString() }));
    });
  })();
  readinessPromise = current;
  try {
    await current;
  } finally {
    if (readinessPromise === current) readinessPromise = null;
  }
}

export async function listOrganizations(): Promise<Organization[]> {
  await ensureOrganizationDataReady();
  return (await getAllRecords("organizations")).sort((a, b) => a.name.localeCompare(b.name, "fr"));
}
export async function getOrganization(id: string): Promise<Organization | undefined> {
  await ensureOrganizationDataReady();
  return getRecordByKey("organizations", id);
}
export async function createOrganization(input: Omit<Organization, "id" | "createdAt" | "updatedAt">): Promise<Organization> {
  await ensureOrganizationDataReady();
  const name = input.name.trim();
  const countryCode = input.countryCode.trim().toUpperCase();
  if (!name || !/^[A-Z]{2}$/.test(countryCode)) throw new Error("Le nom et un code pays ISO à deux lettres sont obligatoires.");
  const now = new Date().toISOString();
  const organization: Organization = { ...input, id: createOrganizationId(), name, countryCode, createdAt: now };
  await withAppTransaction(["organizations"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("organizations").add(organization));
  });
  return organization;
}
export async function updateOrganization(organization: Organization): Promise<Organization> {
  await ensureOrganizationDataReady();
  const name = organization.name.trim();
  const countryCode = organization.countryCode.trim().toUpperCase();
  if (!name || !/^[A-Z]{2}$/.test(countryCode)) throw new Error("Le nom et un code pays ISO à deux lettres sont obligatoires.");
  const updated: Organization = { ...organization, name, countryCode, updatedAt: new Date().toISOString() };
  await withAppTransaction(["organizations"], "readwrite", async (tx) => {
    const store = tx.objectStore("organizations");
    if (!await requestToPromise(store.get(updated.id))) throw new Error("Organisation introuvable.");
    await requestToPromise(store.put(updated));
  });
  return updated;
}
export async function listOrganizationAffiliations(organizationId: string): Promise<OrganizationFederationAffiliation[]> {
  await ensureOrganizationDataReady();
  return (await getRecordsByIndex("organizationFederationAffiliations", "organizationId", organizationId))
    .sort((a, b) => (a.startDate ?? "").localeCompare(b.startDate ?? ""));
}
export async function addOrganizationAffiliation(organizationId: string, federationId: string, startDate: string): Promise<OrganizationFederationAffiliation> {
  await ensureOrganizationDataReady();
  if (!federations.some((item) => item.id === federationId && item.isActive)) throw new Error("Sélectionnez une fédération active.");
  if (!isCalendarDate(startDate)) throw new Error("La date de début est invalide.");
  const affiliation: OrganizationFederationAffiliation = {
    id: createOrganizationId(), organizationId, federationId, startDate, status: "active", createdAt: new Date().toISOString(),
  };
  await withAppTransaction(["organizations", "organizationFederationAffiliations"], "readwrite", async (tx) => {
    const organization = await requestToPromise(tx.objectStore("organizations").get(organizationId)) as Organization | undefined;
    if (!organization) throw new Error("Organisation introuvable.");
    if (!organization.isActive) throw new Error("Une organisation inactive ne peut pas recevoir une nouvelle affiliation.");
    const store = tx.objectStore("organizationFederationAffiliations");
    const existing = await requestToPromise(store.index("organizationId").getAll(organizationId)) as OrganizationFederationAffiliation[];
    if (existing.some((item) => item.federationId === federationId && item.status === "active")) throw new Error("Cette affiliation est déjà active.");
    await requestToPromise(store.add(affiliation));
  });
  return affiliation;
}
export async function updateOrganizationAffiliationStartDate(affiliationId: string, startDate: string): Promise<OrganizationFederationAffiliation> {
  await ensureOrganizationDataReady();
  if (!isCalendarDate(startDate)) throw new Error("La date de début est invalide.");
  return withAppTransaction(["organizationFederationAffiliations"], "readwrite", async (tx) => {
    const store = tx.objectStore("organizationFederationAffiliations");
    const current = await requestToPromise(store.get(affiliationId)) as OrganizationFederationAffiliation | undefined;
    if (!current) throw new Error("Affiliation introuvable.");
    if (current.endDate && startDate > current.endDate) throw new Error("La date de début ne peut pas être postérieure à la date de fin.");
    const updated: OrganizationFederationAffiliation = { ...current, startDate, updatedAt: new Date().toISOString() };
    await requestToPromise(store.put(updated));
    return updated;
  });
}

export async function endOrganizationAffiliation(affiliationId: string, endDate = localCalendarDate()): Promise<OrganizationFederationAffiliation> {
  await ensureOrganizationDataReady();
  if (!isCalendarDate(endDate)) throw new Error("La date de fin est invalide.");
  return withAppTransaction(["organizationFederationAffiliations"], "readwrite", async (tx) => {
    const store = tx.objectStore("organizationFederationAffiliations");
    const current = await requestToPromise(store.get(affiliationId)) as OrganizationFederationAffiliation | undefined;
    if (!current) throw new Error("Affiliation introuvable.");
    if (current.status !== "active") return current;
    if (current.startDate && endDate < current.startDate) throw new Error("La date de fin ne peut pas précéder la date de début.");
    const updated = { ...current, status: "ended" as const, endDate, updatedAt: new Date().toISOString() };
    await requestToPromise(store.put(updated));
    return updated;
  });
}
