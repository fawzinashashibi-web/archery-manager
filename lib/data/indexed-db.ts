import {
  APP_STORE_INDEXES,
  APP_STORE_KEY_PATHS,
  APP_STORE_NAMES,
  type AppStoreName,
} from "@/lib/data/database-schema";

export const APP_DATABASE_NAME = "archery-manager-local";
export const APP_DATABASE_VERSION = 5;

let databasePromise: Promise<IDBDatabase> | null = null;
let activeDatabase: IDBDatabase | null = null;

export function createOrUpgradeStores(database: IDBDatabase, transaction: IDBTransaction): void {
  for (const storeName of APP_STORE_NAMES) {
    const keyPath = APP_STORE_KEY_PATHS[storeName] ?? "id";
    const store = database.objectStoreNames.contains(storeName)
      ? transaction.objectStore(storeName)
      : database.createObjectStore(storeName, { keyPath });

    const indexes = APP_STORE_INDEXES[storeName] ?? [];
    for (const index of indexes) {
      if (!store.indexNames.contains(index.name)) {
        store.createIndex(index.name, index.keyPath, index.options ?? { unique: false });
      }
    }
  }
}

/** Ouvre la base locale et applique les migrations de schéma IndexedDB. */
export function openAppDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new Error("IndexedDB n'est pas disponible dans cet environnement.")
    );
  }

  if (!databasePromise) {
    databasePromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(APP_DATABASE_NAME, APP_DATABASE_VERSION);

      request.onupgradeneeded = () => {
        const database = request.result;
        const transaction = request.transaction;
        if (!transaction) {
          reject(new Error("Impossible d'initialiser le schéma IndexedDB."));
          return;
        }
        createOrUpgradeStores(database, transaction);
      };

      request.onsuccess = () => {
        activeDatabase = request.result;
        activeDatabase.onversionchange = () => {
          activeDatabase?.close();
          activeDatabase = null;
          databasePromise = null;
        };
        resolve(request.result);
      };

      request.onerror = () => {
        databasePromise = null;
        reject(request.error ?? new Error("Échec de l'ouverture d'IndexedDB."));
      };

      request.onblocked = () => {
        // Une autre fenêtre de l'application conserve probablement une ancienne
        // connexion ouverte. Elle devra être fermée pour autoriser l'évolution du schéma.
        console.warn(
          "Ouverture IndexedDB bloquée : fermez les autres fenêtres d'Archery Manager."
        );
      };
    });
  }

  return databasePromise;
}

export function closeAppDatabase(): void {
  activeDatabase?.close();
  activeDatabase = null;
  databasePromise = null;
}

export function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      reject(request.error ?? new Error("Une opération IndexedDB a échoué."));
    };
  });
}

function transactionCompletion(transaction: IDBTransaction): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => {
      reject(transaction.error ?? new Error("La transaction IndexedDB a été annulée."));
    };
    transaction.onerror = () => {
      // L'événement abort fournit l'échec final ; les erreurs de requête sont
      // également propagées par requestToPromise.
    };
  });
}

/**
 * Exécute une opération dans une transaction unique.
 * Le callback ne doit attendre que des requêtes IndexedDB : aucun appel réseau,
 * minuteur ou traitement asynchrone externe ne doit être intercalé.
 */
export async function withAppTransaction<T>(
  storeNames: readonly AppStoreName[],
  mode: IDBTransactionMode,
  operation: (transaction: IDBTransaction) => Promise<T> | T
): Promise<T> {
  if (storeNames.length === 0) {
    throw new Error("Une transaction IndexedDB doit viser au moins un magasin.");
  }

  const database = await openAppDatabase();
  const transaction = database.transaction([...storeNames], mode);
  const completion = transactionCompletion(transaction);

  try {
    const result = await operation(transaction);
    await completion;
    return result;
  } catch (error) {
    try {
      transaction.abort();
    } catch {
      // La transaction peut déjà avoir été annulée ou terminée.
    }
    await completion.catch(() => undefined);
    throw error;
  }
}
