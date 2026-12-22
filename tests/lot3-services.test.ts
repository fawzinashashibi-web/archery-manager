import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
import type { Activity, ActivityCourse, ActivityRulesetSnapshot, Ruleset, RulesetCategory, ScoringRule, ShootingFormat, TargetType, TargetZone } from "@/lib/models";
import { getRecordByKey } from "@/lib/data/repository";
import { closeAppDatabase } from "@/lib/data/indexed-db";
import { ensureCourseDataReady, getActivityCourseData, createActivityCourse, updateActivityCourse, saveActivityTarget, saveTargetComponent, saveTargetPosition, saveComponentPosition, saveTargetShootingConfiguration, associateRulesetWithCourse, duplicateCourse, deleteActivityCourse, deleteActivityTarget, deleteTargetComponent, deleteTargetPosition, reorderActivityTargets } from "@/lib/data/course-service";
import { saveRuleset, deleteRuleset, saveRulesetCategory, deleteRulesetCategory, saveScoringRule, deleteScoringRule, saveShootingFormat, deleteShootingFormat, saveTargetType, deleteTargetType, saveTargetConfiguration, deleteTargetConfiguration, saveTargetZone, deleteTargetZone } from "@/lib/data/ruleset-service";
import { createMediaObjectUrl, deleteMediaAssetIfUnreferenced, getMediaAsset, importImageFile } from "@/lib/data/media-service";

const values = new Map<string, string>();
const storage = {
  getItem: (key: string) => values.get(key) ?? null,
  setItem: (key: string, value: string) => { values.set(key, value); },
  removeItem: (key: string) => { values.delete(key); },
  clear: () => values.clear(),
  key: (index: number) => [...values.keys()][index] ?? null,
  get length() { return values.size; },
};
Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: storage } });

const activity: Activity = { id: "activity-1", title: "Séance historique", type: "individual_training", status: "planned", startsAt: "2026-04-15T10:00:00.000Z", scoringEnabled: true, createdAt: "2026-04-01T10:00:00.000Z" };
const course: ActivityCourse = { id: "course-1", activityId: activity.id, name: "Parcours historique", order: 1, rulesetId: "ruleset-1", rulesetVersion: "1", rulesetSnapshotId: "ruleset-snapshot-1", createdAt: "2026-04-01T10:00:00.000Z" };
const ruleset: Ruleset = { id: "ruleset-1", name: "Règles test", type: "custom", status: "active", version: "1", createdAt: "2026-04-01T10:00:00.000Z" };
const category: RulesetCategory = { id: "category-1", rulesetId: ruleset.id, code: "C1", name: "Catégorie", isActive: true, createdAt: ruleset.createdAt };
const targetType: TargetType = { id: "type-1", code: "T1", name: "Type", category: "3d", rulesetId: ruleset.id, isActive: true, createdAt: ruleset.createdAt };
const legacyTargetConfiguration = { id: "legacy-config-1", targetTypeId: targetType.id, code: "OLD", name: "Legacy config", imageUrl: "/targets/legacy.png", width: 40, height: 50, dimensionUnit: "cm" as const };
const zone: TargetZone = { id: "zone-1", targetTypeId: targetType.id, code: "A", name: "Zone A", order: 1, createdAt: ruleset.createdAt };
const scoringRule: ScoringRule = { id: "score-rule-1", rulesetId: ruleset.id, categoryId: category.id, targetTypeId: targetType.id, targetZoneId: zone.id, points: 10, createdAt: ruleset.createdAt };
const format: ShootingFormat = { id: "format-1", rulesetId: ruleset.id, code: "F1", name: "Format", arrowsPerShootingUnit: 3, stopAfterScoringHit: false, scoreAggregation: "sum", spotCounting: { enabled: false }, isActive: true, createdAt: ruleset.createdAt };
const rulesetSnapshot: ActivityRulesetSnapshot = { id: "ruleset-snapshot-1", courseId: course.id, rulesetId: ruleset.id, rulesetName: ruleset.name, rulesetVersion: ruleset.version, capturedAt: ruleset.createdAt, createdAt: ruleset.createdAt, configuration: { categories: [{ id: category.id, code: category.code, name: category.name }], scoringRules: [{ id: scoringRule.id, categoryId: category.id, targetTypeId: targetType.id, targetZoneId: zone.id, result: "hit", points: 10 }], targetZones: [{ id: zone.id, targetTypeId: targetType.id, code: zone.code, name: zone.name, order: 1 }], targetTypes: [{ id: targetType.id, code: targetType.code, name: targetType.name, category: "3d" }], targetConfigurations: [legacyTargetConfiguration], shootingFormats: [format] } };

function saveLegacyFixtures() {
  const entries: Array<[string, unknown]> = [
    ["archery-manager-activities", [activity]],
    ["archery-manager-activity-courses", [course, { ...course, name: "Duplicate should not replace first" }]],
    ["archery-manager-activity-targets", [{ id: "target-1", courseId: course.id, number: "1", kind: "simple", targetTypeId: targetType.id }, { id: "target-1", courseId: course.id, number: "duplicate", kind: "simple", targetTypeId: targetType.id }]],
    ["archery-manager-rulesets", [ruleset]],
    ["archery-manager-ruleset-categories", [category]],
    ["archery-manager-target-types", [targetType]],
    ["archery-manager-target-zones", [zone]],
    ["archery-manager-scoring-rules", [scoringRule]],
    ["archery-manager-shooting-formats", [format]],
    ["archery-manager-activity-ruleset-snapshots", [rulesetSnapshot]],
  ];
  for (const [key, value] of entries) values.set(key, JSON.stringify(value));
  return new Map(entries.map(([key]) => [key, values.get(key)]));
}

test("legacy import is non-destructive and deduplicated; services preserve snapshots and media references", async () => {
  const originals = saveLegacyFixtures();
  await ensureCourseDataReady();
  for (const [key, raw] of originals) assert.equal(storage.getItem(key), raw, `${key} remains unchanged in localStorage`);

  let data = await getActivityCourseData(activity.id);
  assert.equal(data.courses.length, 1);
  assert.equal(data.courses[0].name, course.name, "the first legacy row wins for duplicate ids");
  assert.equal(data.targets.length, 1);
  assert.equal(data.snapshots.length, 1, "duplicate legacy course ids create a single course snapshot");
  const firstCourseSnapshot = data.snapshots[0];
  assert.equal(firstCourseSnapshot.rulesetSnapshot?.id, rulesetSnapshot.id);
  assert.equal(firstCourseSnapshot.rulesetSnapshot?.configuration.targetConfigurations?.[0]?.imageUrl, legacyTargetConfiguration.imageUrl, "legacy snapshot target configuration remains available without current reference data");

  await saveRuleset(ruleset);
  const otherRuleset: Ruleset = { id: "ruleset-2", name: "Autre règlement", type: "custom", status: "active", version: "1", createdAt: ruleset.createdAt };
  await saveRuleset(otherRuleset);
  await saveRulesetCategory(category);
  await saveTargetType(targetType);
  const otherTargetType: TargetType = { ...targetType, id: "type-2", code: "T2", name: "Autre type" };
  await saveTargetType(otherTargetType);
  await assert.rejects(saveTargetType({ ...targetType, rulesetId: otherRuleset.id }), /type de cible utilisé/i);
  await saveTargetZone(zone);
  await assert.rejects(saveTargetZone({ ...zone, targetTypeId: otherTargetType.id }), /ne peut pas être transférée/i);
  await saveScoringRule(scoringRule);
  await saveShootingFormat(format);
  const associatedSnapshot = await associateRulesetWithCourse(course.id, ruleset.id, category.id, format.id);
  assert.equal(associatedSnapshot.courseId, course.id);
  await assert.rejects(saveShootingFormat({ ...format, rulesetId: otherRuleset.id }), /format de tir utilisé/i);
  await saveRuleset({ ...ruleset, name: "Règles modifiées", version: "2" });
  assert.equal((await getRecordByKey("activityRulesetSnapshots", associatedSnapshot.id))?.rulesetName, ruleset.name, "editing a reference ruleset does not mutate its snapshot");
  await assert.rejects(deleteRuleset(ruleset.id), /instantané historique/i);
  await assert.rejects(deleteRulesetCategory(category.id), /instantané historique/i);
  await assert.rejects(deleteScoringRule(scoringRule.id), /instantané historique/i);
  await assert.rejects(deleteTargetType(targetType.id), /configuration ou un historique/i);
  await assert.rejects(deleteTargetZone(zone.id), /instantané/i);
  await assert.rejects(deleteShootingFormat(format.id), /instantané/i);
  await assert.rejects(saveScoringRule({ ...scoringRule, targetZoneId: "missing-zone" }), /cohérents/i);
  await assert.rejects(saveShootingFormat({ ...format, arrowScoringOverrides: [{ shotNumber: 0, targetZoneId: "missing-zone", points: 3 }] }), /zone invalide/i);

  const createdCourse = await createActivityCourse({ activityId: activity.id, name: "Second course" });
  await updateActivityCourse(createdCourse.id, { name: "Second course edited", targetCount: 2 });
  const compositeTarget = { id: "composite-1", activityId: activity.id, courseId: createdCourse.id, number: "1", kind: "composite" as const, compositeType: "herd" as const, createdAt: ruleset.createdAt };
  await saveActivityTarget(compositeTarget);
  const targetConfiguration = { id: "configuration-1", targetTypeId: targetType.id, code: "CFG", name: "Configuration", imageAssetId: undefined, isActive: true, createdAt: ruleset.createdAt };
  await saveTargetConfiguration(targetConfiguration);
  await assert.rejects(saveTargetConfiguration({ ...targetConfiguration, targetTypeId: otherTargetType.id }), /ne peut pas être transférée/i);
  const component = { id: "component-1", activityTargetId: compositeTarget.id, order: 1, targetTypeId: targetType.id, targetConfigurationId: targetConfiguration.id, createdAt: ruleset.createdAt };
  await saveTargetComponent(component);
  await assert.rejects(deleteTargetConfiguration(targetConfiguration.id), /instantané historique/i);
  const otherTarget = { ...compositeTarget, id: "composite-2", number: "2" };
  await assert.rejects(saveActivityTarget({ id: otherTarget.id, activityId: otherTarget.activityId, courseId: otherTarget.courseId, number: otherTarget.number, kind: "simple", targetTypeId: "missing-type", targetConfigurationId: "configuration-1", createdAt: otherTarget.createdAt }), /type de cible sélectionné n'existe pas/i);
  await saveActivityTarget(otherTarget);
  await assert.rejects(saveActivityTarget({ ...otherTarget, id: "target-1" }), /ne peut pas être déplacée/i);
  await assert.rejects(saveTargetComponent({ ...component, activityTargetId: otherTarget.id }), /ne peut pas être déplacé/i);
  const position = { id: "position-1", activityTargetId: compositeTarget.id, order: 1, code: "A", createdAt: ruleset.createdAt };
  const otherPosition = { ...position, id: "position-2", activityTargetId: otherTarget.id, code: "B" };
  await saveTargetPosition(position);
  await saveTargetPosition(otherPosition);
  await assert.rejects(saveTargetPosition({ ...position, activityTargetId: otherTarget.id }), /ne peut pas être déplacée/i);
  await reorderActivityTargets(createdCourse.id, [otherTarget.id, compositeTarget.id]);
  const crossTargetAssociation = { id: "association-bad", targetComponentId: component.id, targetPositionId: otherPosition.id, order: 1, createdAt: ruleset.createdAt };
  await assert.rejects(saveComponentPosition(crossTargetAssociation), /same target|même cible|cible courante/i);
  const association = { ...crossTargetAssociation, id: "association-1", targetPositionId: position.id, arrowsAllowed: 2 };
  await saveComponentPosition(association);
  await saveTargetShootingConfiguration({ id: "target-shooting-1", activityTargetId: compositeTarget.id, shootingFormatId: format.id, arrowsAllowed: 4, stopAfterScoringHit: true, createdAt: ruleset.createdAt });

  data = await getActivityCourseData(activity.id);
  const beforeMutation = data.snapshots.find((item) => item.id === data.courses.find((item) => item.id === createdCourse.id)?.configurationSnapshotId)!;
  assert.equal(beforeMutation.targets.length, 2);
  await saveActivityTarget({ ...otherTarget, number: "changed" });
  const afterMutation = await getActivityCourseData(activity.id);
  const afterSnapshot = afterMutation.snapshots.find((item) => item.id === afterMutation.courses.find((item) => item.id === createdCourse.id)?.configurationSnapshotId)!;
  assert.equal(beforeMutation.targets.find((item) => item.target.id === otherTarget.id)?.target.number, "1");
  assert.equal(afterSnapshot.targets.find((item) => item.target.id === otherTarget.id)?.target.number, "changed");

  const duplicate = await duplicateCourse(course.id);
  assert.ok(duplicate.rulesetSnapshotId);
  assert.notEqual(duplicate.rulesetSnapshotId, course.rulesetSnapshotId);
  assert.equal((await getRecordByKey("activityRulesetSnapshots", duplicate.rulesetSnapshotId!))?.courseId, duplicate.id);
  assert.equal((await getRecordByKey("activityCourseSnapshots", duplicate.configurationSnapshotId!))?.courseId, duplicate.id);

  const image = new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], "tiny.png", { type: "image/png" });
  await assert.rejects(importImageFile(new File(["not an image"], "fake.png", { type: "image/png" })), /contenu du fichier ne correspond pas/i);
  await assert.rejects(importImageFile(new File(["text"], "fake.txt", { type: "text/plain" })), /Choisissez une image/i);
  const media = await importImageFile(image);
  const storedMedia = await getMediaAsset(media.id);
  assert.equal(storedMedia?.blob.type, "image/png");
  assert.equal(storedMedia?.sizeBytes, image.size);
  assert.equal("url" in (storedMedia ?? {}), false, "temporary object URLs are never stored as media data");
  const objectUrl = await createMediaObjectUrl(media.id);
  assert.ok(objectUrl?.url.startsWith("blob:"));
  objectUrl?.revoke();
  assert.equal(await deleteMediaAssetIfUnreferenced(media.id), true);

  const referencedImage = await importImageFile(image);
  await saveTargetConfiguration({ ...targetConfiguration, id: "configuration-image", code: "CFG-IMAGE", imageAssetId: referencedImage.id });
  await saveActivityTarget({ ...compositeTarget, targetConfigurationId: "configuration-image" });
  assert.equal(await deleteMediaAssetIfUnreferenced(referencedImage.id), false);

  await saveTargetComponent({ ...component, imageAssetId: referencedImage.id });
  await (await import("@/lib/data/indexed-db")).withAppTransaction(["scoreSheets"], "readwrite", (tx) => tx.objectStore("scoreSheets").put({ id: "sheet-target-ref", courseId: createdCourse.id, scoreEntries: [{ targetId: compositeTarget.id }] }));
  await assert.rejects(deleteActivityTarget(compositeTarget.id), /feuille de marque/i);
  await assert.rejects(deleteActivityCourse(createdCourse.id), /feuille de marque/i);
  await (await import("@/lib/data/indexed-db")).withAppTransaction(["shotRecords"], "readwrite", (tx) => tx.objectStore("shotRecords").put({ id: "shot-position-ref", scoreSheetId: "sheet-target-ref", shotNumber: 1, targetId: otherTarget.id, targetPositionId: "position-2", result: "hit", createdAt: ruleset.createdAt }));
  await assert.rejects(deleteTargetPosition("position-2"), /tir historique/i);
  await (await import("@/lib/data/indexed-db")).withAppTransaction(["scoreSheets"], "readwrite", (tx) => tx.objectStore("scoreSheets").put({ id: "sheet-component-ref", courseId: createdCourse.id, scoreEntries: [{ targetId: compositeTarget.id, componentIndex: 0 }] }));
  await assert.rejects(deleteTargetComponent("component-1"), /feuille de marque/i);
  const snapshotCountBeforeRepeat = (await getActivityCourseData(activity.id)).snapshots.length;
  const secondImportUrl = new URL("../lib/data/course-service.ts", import.meta.url);
  secondImportUrl.search = "repeat-migration";
  const secondImport = await import(secondImportUrl.href) as unknown as {
    ensureCourseDataReady?: () => Promise<void>;
    default?: { ensureCourseDataReady?: () => Promise<void> };
  };
  const ensureAgain = secondImport.ensureCourseDataReady ?? secondImport.default?.ensureCourseDataReady;
  assert.equal(typeof ensureAgain, "function", "the fresh module instance exposes its readiness function");
  await ensureAgain!();
  assert.equal((await getActivityCourseData(activity.id)).snapshots.length, snapshotCountBeforeRepeat, "a repeated legacy import does not add another migration snapshot");
  closeAppDatabase();
});
