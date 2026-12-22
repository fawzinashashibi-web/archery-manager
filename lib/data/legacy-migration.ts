import type {
  DatabaseMetadataRecord,
  LegacyCollectionRecord,
} from "@/lib/data/database-schema";
import {
  requestToPromise,
  withAppTransaction,
} from "@/lib/data/indexed-db";
import { getRecordByKey, putRecord } from "@/lib/data/repository";

/**
 * Clés localStorage repérées dans l'archive source.
 * Les valeurs sont copiées telles quelles dans IndexedDB ; les clés d'origine
 * ne sont jamais supprimées par cette migration.
 */
export const LEGACY_LOCAL_STORAGE_KEYS = [
  "archery-manager-activities",
  "archery-manager-activity-courses",
  "archery-manager-activity-participants",
  "archery-manager-activity-targets",
  "archery-manager-activity-ruleset-snapshots",
  "archery-manager-score-sheets",
  "archery-manager-rulesets",
  "archery-manager-ruleset-categories",
  "archery-manager-target-types",
  "archery-manager-target-configurations",
  "archery-manager-target-zones",
  "archery-manager-scoring-rules",
  "archery-manager-shooting-formats",
  "archers",
  "archivedArchers",
  "organizations",
  "organizationFederationAffiliations",
  "archerBows",
  "archerArrowSets",
  "archerDraftFromArchive",
] as const;

export type LegacyLocalStorageKey = (typeof LEGACY_LOCAL_STORAGE_KEYS)[number];

const SNAPSHOT_METADATA_KEY = "legacy-local-storage-snapshot-v1";

export type LegacyCaptureResult = {
  status: "captured" | "already_captured" | "no_browser_storage";
  capturedCount: number;
  missingKeys: string[];
  parseErrors: string[];
  capturedAt?: string;
};

function parseLegacyValue(key: string, rawValue: string, capturedAt: string): LegacyCollectionRecord {
  try {
    return {
      key,
      rawValue,
      value: JSON.parse(rawValue) as unknown,
      capturedAt,
    };
  } catch (error) {
    return {
      key,
      rawValue,
      value: null,
      capturedAt,
      parseError: error instanceof Error ? error.message : "JSON invalide",
    };
  }
}

/**
 * Capture une seule fois les valeurs localStorage connues dans IndexedDB.
 * Les clés localStorage originales restent intactes comme sauvegarde de sécurité.
 * Cette fonction doit être appelée depuis un composant ou service côté navigateur.
 */
export async function captureLegacyLocalStorageOnce(): Promise<LegacyCaptureResult> {
  if (typeof window === "undefined") {
    return {
      status: "no_browser_storage",
      capturedCount: 0,
      missingKeys: [...LEGACY_LOCAL_STORAGE_KEYS],
      parseErrors: [],
    };
  }

  const capturedAt = new Date().toISOString();
  const records: LegacyCollectionRecord[] = [];
  const missingKeys: string[] = [];
  const parseErrors: string[] = [];

  for (const key of LEGACY_LOCAL_STORAGE_KEYS) {
    let rawValue: string | null;
    try {
      rawValue = window.localStorage.getItem(key);
    } catch (error) {
      throw new Error(
        `Impossible de lire localStorage (${key}) : ${error instanceof Error ? error.message : "accès refusé"}`
      );
    }

    if (rawValue === null) {
      missingKeys.push(key);
      continue;
    }

    const record = parseLegacyValue(key, rawValue, capturedAt);
    if (record.parseError) parseErrors.push(key);
    records.push(record);
  }

  return withAppTransaction(
    ["legacyCollections", "metadata"],
    "readwrite",
    async (transaction) => {
      const metadataStore = transaction.objectStore("metadata");
      const existing = await requestToPromise(
        metadataStore.get(SNAPSHOT_METADATA_KEY)
      ) as DatabaseMetadataRecord | undefined;

      const legacyStore = transaction.objectStore("legacyCollections");
      if (existing) {
        const value = existing.value as { capturedCount?: number; missingKeys?: string[]; parseErrors?: string[]; capturedAt?: string };
        const added: LegacyCollectionRecord[] = [];
        for (const record of records) {
          const prior = await requestToPromise(legacyStore.get(record.key));
          if (!prior) {
            await requestToPromise(legacyStore.put(record));
            added.push(record);
          }
        }
        const updatedValue = {
          ...value,
          capturedCount: (value.capturedCount ?? 0) + added.length,
          missingKeys: (value.missingKeys ?? []).filter((key) => !added.some((record) => record.key === key)),
          parseErrors: [...new Set([...(value.parseErrors ?? []), ...added.filter((record) => record.parseError).map((record) => record.key)])],
        };
        await requestToPromise(metadataStore.put({ ...existing, value: updatedValue, updatedAt: capturedAt }));
        return {
          status: "already_captured",
          capturedCount: updatedValue.capturedCount,
          missingKeys: updatedValue.missingKeys,
          parseErrors: updatedValue.parseErrors,
          capturedAt: value.capturedAt,
        };
      }

      await Promise.all(records.map((record) => requestToPromise(legacyStore.put(record))));

      const metadata: DatabaseMetadataRecord = {
        key: SNAPSHOT_METADATA_KEY,
        value: {
          capturedAt,
          capturedCount: records.length,
          missingKeys,
          parseErrors,
        },
        updatedAt: capturedAt,
      };
      await requestToPromise(metadataStore.put(metadata));

      return {
        status: "captured",
        capturedCount: records.length,
        missingKeys,
        parseErrors,
        capturedAt,
      };
    }
  );
}

export async function getLegacyCollectionRecord(
  key: LegacyLocalStorageKey
): Promise<LegacyCollectionRecord | undefined> {
  return getRecordByKey("legacyCollections", key);
}

/** Lit une valeur legacy déjà capturée, sans réinterroger localStorage. */
export async function readCapturedLegacyValue<T>(
  key: LegacyLocalStorageKey,
  fallback: T
): Promise<T> {
  const record = await getLegacyCollectionRecord(key);
  if (!record) return fallback;
  if (record.parseError) {
    throw new Error(`Les données historiques « ${key} » ne sont pas un JSON valide.`);
  }
  return record.value as T;
}

/**
 * Écrit une valeur de transition dans l'object store legacyCollections.
 * Les écrans migrés doivent ensuite utiliser les repositories métier typés.
 */
export async function writeLegacyValue<T>(
  key: LegacyLocalStorageKey,
  value: T
): Promise<void> {
  const now = new Date().toISOString();
  const rawValue = JSON.stringify(value);
  if (rawValue === undefined) {
    throw new Error("La valeur legacy ne peut pas être sérialisée en JSON.");
  }
  const record: LegacyCollectionRecord = {
    key,
    rawValue,
    value,
    capturedAt: now,
  };
  await putRecord("legacyCollections", record);
}
