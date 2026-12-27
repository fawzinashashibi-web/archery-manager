import {
  requestToPromise,
  withAppTransaction,
} from "@/lib/data/indexed-db";
import type {
  AppStoreMap,
  AppStoreName,
} from "@/lib/data/database-schema";

export type RecordUpdater<T> = (current: T) => T;

export async function getAllRecords<K extends AppStoreName>(
  storeName: K
): Promise<AppStoreMap[K][]> {
  return withAppTransaction([storeName], "readonly", async (transaction) => {
    return requestToPromise(
      transaction.objectStore(storeName).getAll()
    ) as Promise<AppStoreMap[K][]>;
  });
}

export async function getRecordByKey<K extends AppStoreName>(
  storeName: K,
  key: IDBValidKey
): Promise<AppStoreMap[K] | undefined> {
  return withAppTransaction([storeName], "readonly", async (transaction) => {
    return requestToPromise(
      transaction.objectStore(storeName).get(key)
    ) as Promise<AppStoreMap[K] | undefined>;
  });
}

export async function getRecordsByIndex<K extends AppStoreName>(
  storeName: K,
  indexName: string,
  query?: IDBValidKey | IDBKeyRange
): Promise<AppStoreMap[K][]> {
  return withAppTransaction([storeName], "readonly", async (transaction) => {
    const store = transaction.objectStore(storeName);
    if (!store.indexNames.contains(indexName)) {
      throw new Error(`Index IndexedDB inconnu : ${storeName}.${indexName}`);
    }
    const index = store.index(indexName);
    const request = query === undefined ? index.getAll() : index.getAll(query);
    return requestToPromise(request) as Promise<AppStoreMap[K][]>;
  });
}

export async function putRecord<K extends AppStoreName>(
  storeName: K,
  record: AppStoreMap[K]
): Promise<void> {
  await withAppTransaction([storeName], "readwrite", async (transaction) => {
    await requestToPromise(transaction.objectStore(storeName).put(record));
  });
}

export async function putRecords<K extends AppStoreName>(
  storeName: K,
  records: readonly AppStoreMap[K][]
): Promise<void> {
  await withAppTransaction([storeName], "readwrite", async (transaction) => {
    const store = transaction.objectStore(storeName);
    await Promise.all(records.map((record) => requestToPromise(store.put(record))));
  });
}

/** Remplace atomiquement tout le contenu d'un magasin. */
export async function replaceAllRecords<K extends AppStoreName>(
  storeName: K,
  records: readonly AppStoreMap[K][]
): Promise<void> {
  await withAppTransaction([storeName], "readwrite", async (transaction) => {
    const store = transaction.objectStore(storeName);
    await requestToPromise(store.clear());
    await Promise.all(records.map((record) => requestToPromise(store.put(record))));
  });
}

export async function deleteRecord<K extends AppStoreName>(
  storeName: K,
  key: IDBValidKey
): Promise<void> {
  await withAppTransaction([storeName], "readwrite", async (transaction) => {
    await requestToPromise(transaction.objectStore(storeName).delete(key));
  });
}

export async function clearStore<K extends AppStoreName>(storeName: K): Promise<void> {
  await withAppTransaction([storeName], "readwrite", async (transaction) => {
    await requestToPromise(transaction.objectStore(storeName).clear());
  });
}

/** Lecture-modification-écriture atomique d'un enregistrement identifié par sa clé. */
export async function updateRecord<K extends AppStoreName>(
  storeName: K,
  key: IDBValidKey,
  updater: RecordUpdater<AppStoreMap[K]>
): Promise<AppStoreMap[K] | undefined> {
  return withAppTransaction([storeName], "readwrite", async (transaction) => {
    const store = transaction.objectStore(storeName);
    const current = await requestToPromise(store.get(key)) as AppStoreMap[K] | undefined;
    if (current === undefined) return undefined;

    const updated = updater(current);
    await requestToPromise(store.put(updated));
    return updated;
  });
}

export async function countRecords<K extends AppStoreName>(
  storeName: K
): Promise<number> {
  return withAppTransaction([storeName], "readonly", async (transaction) => {
    return requestToPromise(transaction.objectStore(storeName).count());
  });
}
