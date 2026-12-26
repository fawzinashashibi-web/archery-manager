import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
import { APP_STORE_INDEXES, APP_STORE_KEY_PATHS, APP_STORE_NAMES } from "@/lib/data/database-schema";
import { createOrUpgradeStores } from "@/lib/data/indexed-db";

const addedStore = "activityCourseSnapshots";

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function openVersionOne(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      for (const storeName of APP_STORE_NAMES.filter((item) => item !== addedStore)) {
        const store = database.createObjectStore(storeName, { keyPath: APP_STORE_KEY_PATHS[storeName] ?? "id" });
        for (const index of APP_STORE_INDEXES[storeName] ?? []) store.createIndex(index.name, index.keyPath, index.options ?? { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function upgradeToVersionTwo(name: string, fail = false): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    request.onupgradeneeded = () => {
      const transaction = request.transaction;
      if (!transaction) throw new Error("Missing upgrade transaction");
      createOrUpgradeStores(request.result, transaction);
      if (fail) transaction.abort();
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function deleteDatabase(name: string): Promise<void> {
  return requestResult(indexedDB.deleteDatabase(name)).then(() => undefined);
}

test("version 1 to 2 keeps existing records and indexes and creates course snapshots", async () => {
  const name = `archery-lot3-upgrade-${Math.random().toString(36).slice(2)}`;
  const versionOne = await openVersionOne(name);
  const seed = versionOne.transaction(["activities", "activityCourses"], "readwrite");
  seed.objectStore("activities").put({ id: "activity-1", title: "Legacy" });
  seed.objectStore("activityCourses").put({ id: "course-1", activityId: "activity-1", name: "Course" });
  await new Promise<void>((resolve, reject) => { seed.oncomplete = () => resolve(); seed.onerror = () => reject(seed.error); });
  versionOne.close();

  const upgraded = await upgradeToVersionTwo(name);
  assert.equal(upgraded.version, 2);
  for (const storeName of APP_STORE_NAMES) assert.equal(upgraded.objectStoreNames.contains(storeName), true, `${storeName} exists`);
  const transaction = upgraded.transaction(["activities", "activityCourses", addedStore], "readonly");
  assert.deepEqual(await requestResult(transaction.objectStore("activities").get("activity-1")), { id: "activity-1", title: "Legacy" });
  assert.deepEqual(await requestResult(transaction.objectStore("activityCourses").get("course-1")), { id: "course-1", activityId: "activity-1", name: "Course" });
  const snapshots = transaction.objectStore(addedStore);
  assert.equal(snapshots.keyPath, "id");
  assert.deepEqual([...snapshots.indexNames].sort(), (APP_STORE_INDEXES[addedStore] ?? []).map((item) => item.name).sort());
  for (const storeName of APP_STORE_NAMES.filter((item) => item !== addedStore)) {
    const store = upgraded.transaction(storeName, "readonly").objectStore(storeName);
    assert.deepEqual([...store.indexNames].sort(), (APP_STORE_INDEXES[storeName] ?? []).map((item) => item.name).sort(), `${storeName} indexes unchanged`);
    assert.equal(store.keyPath, APP_STORE_KEY_PATHS[storeName] ?? "id", `${storeName} key path unchanged`);
    for (const definition of APP_STORE_INDEXES[storeName] ?? []) {
      const index = store.index(definition.name);
      assert.deepEqual(index.keyPath, definition.keyPath, `${storeName}.${definition.name} key path unchanged`);
      assert.equal(index.unique, definition.options?.unique ?? false, `${storeName}.${definition.name} uniqueness unchanged`);
    }
  }
  upgraded.close();

  const reopened = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name, 2);
    request.onupgradeneeded = () => reject(new Error("Reopening version 2 unexpectedly ran an upgrade"));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  assert.equal(reopened.version, 2);
  assert.deepEqual(await requestResult(reopened.transaction("activityCourses", "readonly").objectStore("activityCourses").get("course-1")), { id: "course-1", activityId: "activity-1", name: "Course" });
  reopened.close();
  await deleteDatabase(name);
});

test("a failed version upgrade rolls back schema changes and preserves version 1 records", async () => {
  const name = `archery-lot3-rollback-${Math.random().toString(36).slice(2)}`;
  const versionOne = await openVersionOne(name);
  await requestResult(versionOne.transaction("activities", "readwrite").objectStore("activities").put({ id: "kept", title: "Still here" }));
  versionOne.close();

  await assert.rejects(upgradeToVersionTwo(name, true));
  const reopened = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(name);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  assert.equal(reopened.version, 1);
  assert.equal(reopened.objectStoreNames.contains(addedStore), false);
  assert.deepEqual(await requestResult(reopened.transaction("activities", "readonly").objectStore("activities").get("kept")), { id: "kept", title: "Still here" });
  reopened.close();
  await deleteDatabase(name);
});
