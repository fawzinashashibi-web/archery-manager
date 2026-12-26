import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
import { APP_STORE_INDEXES, APP_STORE_KEY_PATHS, APP_STORE_NAMES } from "@/lib/data/database-schema";
import { APP_DATABASE_VERSION, createOrUpgradeStores } from "@/lib/data/indexed-db";

const lot4Stores = ["officialScores", "scoreSheetReceipts", "scoreSheetReceiptResolutions", "competitionScoreCorrections", "competitionScoreDisputes", "competitionScoreDisputeEvents", "scoreWorkflowNotifications"] as const;
const lot4ScoreSheetIndexes = new Set(["correctionRoundId"]);

function request<T>(value: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { value.onsuccess = () => resolve(value.result); value.onerror = () => reject(value.error); });
}

function openVersionThree(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(name, 3);
    opening.onupgradeneeded = () => {
      const database = opening.result;
      for (const storeName of APP_STORE_NAMES.filter((store) => store !== "scoreWorkflowNotifications")) {
        const store = database.createObjectStore(storeName, { keyPath: APP_STORE_KEY_PATHS[storeName] ?? "id" });
        const indexes = (APP_STORE_INDEXES[storeName] ?? []).filter((index) => storeName !== "scoreSheets" || !lot4ScoreSheetIndexes.has(index.name));
        for (const index of indexes) store.createIndex(index.name, index.keyPath, index.options ?? { unique: false });
      }
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
}

test("version 3 to 4 adds score workflow notifications and indexes without losing old sheets or shots", async () => {
  assert.ok(APP_DATABASE_VERSION >= 4, "the current database schema must include the version 4 migration");
  const name = `archery-lot4-upgrade-${Math.random().toString(36).slice(2)}`;
  const v3 = await openVersionThree(name);
  const seed = v3.transaction(["scoreSheets", "shotRecords"], "readwrite");
  seed.objectStore("scoreSheets").put({ id: "old-sheet", activityId: "activity", courseId: "course", status: "completed", createdAt: "2026-01-01" });
  seed.objectStore("shotRecords").put({ id: "old-shot", scoreSheetId: "old-sheet", shotNumber: 1, targetId: "target", result: "hit", createdAt: "2026-01-01" });
  await new Promise<void>((resolve, reject) => { seed.oncomplete = () => resolve(); seed.onerror = () => reject(seed.error); });
  v3.close();

  const v4 = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(name, 4);
    opening.onupgradeneeded = () => {
      const transaction = opening.transaction;
      if (!transaction) throw new Error("Missing schema upgrade transaction");
      createOrUpgradeStores(opening.result, transaction);
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  assert.equal(v4.version, 4);
  for (const storeName of lot4Stores) assert.equal(v4.objectStoreNames.contains(storeName), true);
  const transaction = v4.transaction(["scoreSheets", "shotRecords", ...lot4Stores], "readonly");
  assert.deepEqual(await request(transaction.objectStore("scoreSheets").get("old-sheet")), { id: "old-sheet", activityId: "activity", courseId: "course", status: "completed", createdAt: "2026-01-01" });
  assert.deepEqual(await request(transaction.objectStore("shotRecords").get("old-shot")), { id: "old-shot", scoreSheetId: "old-sheet", shotNumber: 1, targetId: "target", result: "hit", createdAt: "2026-01-01" });
  assert.equal(transaction.objectStore("scoreSheets").index("entryKey").unique, true);
  assert.equal(transaction.objectStore("officialScores").index("participantCourseKey").unique, true);
  assert.equal(transaction.objectStore("scoreSheetReceipts").index("requestId").unique, true);
  v4.close();
  await request(indexedDB.deleteDatabase(name));
});


test("version 5 to 6 ajoute le registre personnel sans altérer les feuilles existantes", async () => {
  assert.ok(APP_DATABASE_VERSION >= 7);
  const name = `archery-lot4-upgrade-v5-${Math.random().toString(36).slice(2)}`;
  const v5 = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(name, 5);
    opening.onupgradeneeded = () => {
      const database = opening.result;
      for (const storeName of APP_STORE_NAMES.filter((store) => store !== "personalActivityRecords" && store !== "archerCompetitionRecordRemovals")) {
        const objectStore = database.createObjectStore(storeName, { keyPath: APP_STORE_KEY_PATHS[storeName] ?? "id" });
        const indexes = (APP_STORE_INDEXES[storeName] ?? []).filter((index) => !(storeName === "officialScores" && index.name === "archerProfileId"));
        for (const index of indexes) objectStore.createIndex(index.name, index.keyPath, index.options ?? { unique: false });
      }
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  const seed = v5.transaction(["scoreSheets"], "readwrite");
  seed.objectStore("scoreSheets").put({ id: "kept-sheet", activityId: "activity", courseId: "course", status: "completed", createdAt: "2026-01-01" });
  await new Promise<void>((resolve, reject) => { seed.oncomplete = () => resolve(); seed.onerror = () => reject(seed.error); });
  v5.close();
  const v6 = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(name, 6);
    opening.onupgradeneeded = () => {
      const transaction = opening.transaction;
      if (!transaction) throw new Error("Missing schema upgrade transaction");
      createOrUpgradeStores(opening.result, transaction);
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  assert.equal(v6.version, 6);
  assert.equal(v6.objectStoreNames.contains("personalActivityRecords"), true);
  const tx = v6.transaction(["scoreSheets", "personalActivityRecords"], "readonly");
  assert.deepEqual(await request(tx.objectStore("scoreSheets").get("kept-sheet")), { id: "kept-sheet", activityId: "activity", courseId: "course", status: "completed", createdAt: "2026-01-01" });
  assert.equal(tx.objectStore("personalActivityRecords").index("sourceScoreSheetId").unique, true);
  v6.close();
  await request(indexedDB.deleteDatabase(name));
});


test("version 6 to 7 adds archer-owned competition result removals without deleting organizer records", async () => {
  const name = `archery-lot4-upgrade-v6-${Math.random().toString(36).slice(2)}`;
  const v6 = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(name, 6);
    opening.onupgradeneeded = () => {
      const database = opening.result;
      for (const storeName of APP_STORE_NAMES.filter((store) => store !== "archerCompetitionRecordRemovals")) {
        const objectStore = database.createObjectStore(storeName, { keyPath: APP_STORE_KEY_PATHS[storeName] ?? "id" });
        const indexes = (APP_STORE_INDEXES[storeName] ?? []).filter((index) => !(storeName === "officialScores" && index.name === "archerProfileId"));
        for (const index of indexes) objectStore.createIndex(index.name, index.keyPath, index.options ?? { unique: false });
      }
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  const seed = v6.transaction(["officialScores", "scoreSheets"], "readwrite");
  seed.objectStore("officialScores").put({ id: "official-kept", archerProfileId: "archer-1", officialScore: 42 });
  seed.objectStore("scoreSheets").put({ id: "organizer-sheet-kept", activityId: "competition-1" });
  await new Promise<void>((resolve, reject) => { seed.oncomplete = () => resolve(); seed.onerror = () => reject(seed.error); });
  v6.close();

  const v7 = await new Promise<IDBDatabase>((resolve, reject) => {
    const opening = indexedDB.open(name, 7);
    opening.onupgradeneeded = () => {
      const transaction = opening.transaction;
      if (!transaction) throw new Error("Missing schema upgrade transaction");
      createOrUpgradeStores(opening.result, transaction);
    };
    opening.onsuccess = () => resolve(opening.result);
    opening.onerror = () => reject(opening.error);
  });
  assert.equal(v7.version, 7);
  assert.equal(v7.objectStoreNames.contains("archerCompetitionRecordRemovals"), true);
  const tx = v7.transaction(["officialScores", "scoreSheets", "archerCompetitionRecordRemovals"], "readonly");
  assert.deepEqual(await request(tx.objectStore("officialScores").get("official-kept")), { id: "official-kept", archerProfileId: "archer-1", officialScore: 42 });
  assert.deepEqual(await request(tx.objectStore("scoreSheets").get("organizer-sheet-kept")), { id: "organizer-sheet-kept", activityId: "competition-1" });
  assert.ok(tx.objectStore("archerCompetitionRecordRemovals").indexNames.contains("archerProfileId"));
  assert.ok(tx.objectStore("officialScores").indexNames.contains("archerProfileId"), "the archer index is added to existing official results");
  v7.close();
  await request(indexedDB.deleteDatabase(name));
});
