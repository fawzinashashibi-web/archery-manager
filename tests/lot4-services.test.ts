import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import test from "node:test";
import type { Activity, ActivityCourse, ActivityCourseSnapshot, ActivityParticipant, ActivityRulesetSnapshot, PersonalActivityRecord, OfficialScore, ScoreSheet, ShotRecord } from "@/lib/models";
import { APP_DATABASE_NAME, closeAppDatabase, openAppDatabase, requestToPromise, withAppTransaction } from "@/lib/data/indexed-db";
import { createDisputeRevisionPair, deleteTrainingScoreSheetForArcher, listValidatedTrainingScoreSheetsForArcher, createDoubleMarkedScoreSheets, createScoreSheet, createMissingTrainingScoreSheets, completeTrainingScoreSheets, listScoreWorkflowNotifications, resolveScoreSheetDivergence, saveScoreSheetSummary, setScoreSheetEntryStatus, submitScoreSheet, validateOfficialScore } from "@/lib/data/score-sheet-service";
import { deleteShotRecord, saveShotRecord, listShotRecords } from "@/lib/data/shot-record-service";
import { deleteCompetitionResultForArcher, deleteCompetitionScoreSheetForArcher, listCompetitionResultsForArcher } from "@/lib/data/archer-competition-result-service";
import { deletePersonalActivityRecord, getPersonalActivityRecordById, getPersonalActivityRecordBySourceSheet, listPersonalActivityRecords, saveTrainingScoreSheetToPersonalActivities } from "@/lib/data/personal-activity-service";
import { setScoreSheetTargetValidated, setScoreSheetTargetCountValidated } from "@/lib/data/score-sheet-target-validation-service";
import { applyOfficialScoreCorrection, listScoreCorrections } from "@/lib/data/competition-score-correction-service";
import { createScoreDispute, listScoreDisputeEvents, updateScoreDispute } from "@/lib/data/competition-score-dispute-service";
import { migrateLegacyScoreSheets } from "@/lib/data/score-sheet-migration";
import { getAllRecords } from "@/lib/data/repository";
import { associateRulesetWithCourse, createActivityCourse, duplicateCourse, getActivityCourseData, saveActivityTarget, deleteActivityTarget, saveTargetShootingConfiguration, validateActivityCourseTargets, validateOpenTrainingTargetCount } from "@/lib/data/course-service";
import { selectCanonicalTrainingScoreSheets } from "@/lib/data/score-sheet-service";
import { ensureTrainingReferenceDataSeeded } from "@/lib/data/training-reference-seed";
import { deleteUnreferencedMediaAssets } from "@/lib/data/media-service";
import { addArcherToActivity, deleteVisitorParticipationData, deleteTrainingActivity, deleteTrainingActivityForArcher, listTrainingActivitiesForArcher, completeTrainingActivity, createTrainingActivity, updateActivityParticipantStatus, updateCompetitionParticipantRegistration, updateTrainingActivity, updateCompetitionOrganizerLogo } from "@/lib/data/activity-service";
import { addOrganizationAffiliation, createOrganization, ensureOrganizationDataReady, endOrganizationAffiliation, getOrganization, listOrganizationAffiliations, listOrganizations, updateOrganization, updateOrganizationAffiliationStartDate } from "@/lib/data/organization-service";
import { hasCompleteScoringRuleValidity, isDateWithinValidityPeriod } from "@/lib/models/activity-ruleset-snapshot";
import { calculateTargetLaneScore, calculateTargetScore } from "@/lib/data/target-score-calculation";
import { buildTrainingScoringLanes, calculateTrainingScoreSummary } from "@/lib/data/training-score-calculation";
import { selectTrainingScoreZones } from "@/lib/data/training-score-options";
import { filterShootingFormatsForRegulation } from "@/lib/data/shooting-configuration";
import type { Ruleset, ShootingFormat } from "@/lib/models";
import { archiveArcherDirectoryRecord, listActiveArchers, saveArcherDirectoryRecord } from "@/lib/data/archer-directory-service";

const localValues = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => localValues.get(key) ?? null,
  setItem: (key: string, value: string) => { localValues.set(key, value); },
  removeItem: (key: string) => { localValues.delete(key); },
  clear: () => { localValues.clear(); },
  key: (index: number) => [...localValues.keys()][index] ?? null,
  get length() { return localValues.size; },
};
Object.defineProperty(globalThis, "window", { configurable: true, value: { localStorage: localStorageMock } });
test("V1 fiches de marque : seuls les scores autorisés par Animal Round et Two-shoot sont proposés", () => {
  const zones = [
    { id: "animal-kill", targetTypeId: "3d", code: "KILL", name: "Kill", order: 1 },
    { id: "animal-wound", targetTypeId: "3d", code: "WOUND", name: "Wound", order: 2 },
    { id: "two-vital", targetTypeId: "3d", code: "VITAL_KILL", name: "Vital Kill", order: 3 },
    { id: "two-kill", targetTypeId: "3d", code: "TWO_KILL", name: "Kill", order: 4 },
    { id: "two-wound", targetTypeId: "3d", code: "WOUNDED", name: "Wounded", order: 5 },
    { id: "spot", targetTypeId: "3d", code: "SPOT", name: "Spot", order: 6, isSpot: true },
    { id: "spot-legacy", targetTypeId: "3d", code: "SPOT_ZONE", name: "Spot zone", order: 7 },
    { id: "other-target", targetTypeId: "paper", code: "KILL", name: "Kill", order: 1 },
  ];

  const animal = selectTrainingScoreZones(zones, "3d", { code: "IFAA_ANIMAL_ROUND", name: "Animal Round" });
  assert.deepEqual(animal.map((zone) => zone.id), ["animal-kill", "animal-wound"]);

  const animalLegacyCode = selectTrainingScoreZones(zones, "3d", { code: "IFAA-ANIMALROUND-3D" });
  assert.deepEqual(animalLegacyCode.map((zone) => zone.id), ["animal-kill", "animal-wound"]);

  const twoShoot = selectTrainingScoreZones(zones, "3d", { code: "TWO_SHOOT_FFTL", name: "Two-shoot FFTL" });
  assert.deepEqual(twoShoot.map((zone) => zone.id), ["two-vital", "two-kill", "two-wound"]);

  const twoShootFfta = selectTrainingScoreZones(zones, "3d", { code: "TWO_SHOOT_FFTA", name: "Two-shoot FFTA" });
  assert.deepEqual(twoShootFfta.map((zone) => zone.id), ["two-vital", "two-kill", "two-wound"]);

  // Le nom du règlement suffit à reconnaître un format si son ID est absent.
  const animalWithoutFormatId = selectTrainingScoreZones(zones, "3d", null, "IFAA Animal Round");
  assert.deepEqual(animalWithoutFormatId.map((zone) => zone.id), ["animal-kill", "animal-wound"]);

  // Sans format ni nom de règlement, ne jamais afficher le catalogue complet.
  assert.deepEqual(selectTrainingScoreZones(zones, "3d", null), []);
});


test("V1 règlement amical : tous les formats actifs restent disponibles, quelle que soit leur fédération d'origine", () => {
  const rulesets = [
    { id: "rules-fftl", status: "active", federationId: "fed-fftl" },
    { id: "rules-ffta", status: "active", federationId: "fed-ffta" },
  ] as unknown as Ruleset[];
  const formats = [
    { id: "animal-round", rulesetId: "rules-fftl", isActive: true, name: "Animal Round" },
    { id: "two-shoot-fftl", rulesetId: "rules-fftl", isActive: true, name: "Two-shoot FFTL" },
    { id: "two-shoot-ffta", rulesetId: "rules-ffta", isActive: true, name: "Two-shoot FFTA" },
    { id: "inactive", rulesetId: "rules-ffta", isActive: false, name: "Format archivé" },
  ] as unknown as ShootingFormat[];

  assert.deepEqual(
    filterShootingFormatsForRegulation(formats, rulesets, "amical").map((format) => format.id),
    ["animal-round", "two-shoot-fftl", "two-shoot-ffta"],
  );
  assert.deepEqual(
    filterShootingFormatsForRegulation(formats, rulesets, "fed-fftl").map((format) => format.id),
    ["animal-round", "two-shoot-fftl"],
  );
});

async function resetDatabase(): Promise<void> {
  closeAppDatabase();
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(APP_DATABASE_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("test database delete blocked"));
  });
  localValues.clear();
  await openAppDatabase();
}

test("V1 annuaire : les archers enregistrés sont partagés entre les fiches historiques et les profils IndexedDB", async () => {
  await resetDatabase();
  localStorageMock.setItem("archers", JSON.stringify([
    { id: "archer-local", firstName: "Alice", lastName: "Martin", email: "alice@example.fr" },
    { id: "archer-duplicate", firstName: "Nom local", lastName: "Prioritaire" },
  ]));

  await withAppTransaction(["people", "archerProfiles"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("people").put({
      id: "person-db",
      firstName: "Benoît",
      lastName: "Durand",
      createdAt: "2026-01-01T00:00:00.000Z",
    }));
    await requestToPromise(tx.objectStore("people").put({
      id: "person-duplicate",
      firstName: "Nom IndexedDB",
      lastName: "Ignoré",
      createdAt: "2026-01-01T00:00:00.000Z",
    }));
    await requestToPromise(tx.objectStore("archerProfiles").put({
      id: "archer-db",
      personId: "person-db",
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
    }));
    await requestToPromise(tx.objectStore("archerProfiles").put({
      id: "archer-duplicate",
      personId: "person-duplicate",
      status: "active",
      createdAt: "2026-01-01T00:00:00.000Z",
    }));
    await requestToPromise(tx.objectStore("archerProfiles").put({
      id: "archer-inactive",
      personId: "person-db",
      status: "inactive",
      createdAt: "2026-01-01T00:00:00.000Z",
    }));
  });

  const archers = await listActiveArchers();
  assert.deepEqual(archers.map((item) => item.id), [
    "archer-db",
    "archer-local",
    "archer-duplicate",
  ]);
  assert.equal(archers.find((item) => item.id === "archer-duplicate")?.firstName, "Nom local");
});

test("V1 annuaire : création, modification et archivage synchronisent les affiliations et licences", async () => {
  await resetDatabase();
  const organization = await createOrganization({
    name: "Compagnie Annuaire",
    countryCode: "FR",
    organizationType: "club",
    isActive: true,
  });

  await saveArcherDirectoryRecord({
    id: "archer-directory-test",
    personHistoryId: "person-directory-test",
    firstName: "Camille",
    lastName: "Durand",
    email: "camille@example.fr",
    memberships: [{
      id: "membership-directory-test",
      organizationId: organization.id,
      licenses: [{
        id: "license-directory-test",
        federationId: "fed-fftl",
        number: "FFTL-123",
      }],
    }],
  });

  assert.equal((await listActiveArchers()).some((item) => item.id === "archer-directory-test"), true);
  const memberships = await getAllRecords("memberships");
  const licenses = await getAllRecords("licenses");
  assert.equal(memberships.find((item) => item.id === "membership-directory-test")?.status, "active");
  assert.equal(licenses.find((item) => item.id === "license-directory-test")?.number, "FFTL-123");

  await archiveArcherDirectoryRecord("archer-directory-test");
  assert.equal((await listActiveArchers()).some((item) => item.id === "archer-directory-test"), false);
  assert.equal((await getAllRecords("memberships")).find((item) => item.id === "membership-directory-test")?.status, "ended");
  assert.equal((await getAllRecords("licenses")).find((item) => item.id === "license-directory-test")?.status, "expired");
});

async function seed(components = [{ id: "component-1", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" }]) {
  const activity: Activity = { id: "activity-1", title: "Test", type: "competition", status: "planned", startsAt: "2026-01-01T00:00:00.000Z", scoringEnabled: true, createdAt: "2026-01-01T00:00:00.000Z" };
  const course: ActivityCourse = { id: "course-1", activityId: activity.id, name: "Parcours", order: 1, configurationSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", createdAt: activity.createdAt };
  const participant: ActivityParticipant = { id: "participant-1", activityId: activity.id, visitorIdentity: { firstName: "Zoé", lastName: "Visiteur" }, identitySnapshot: { firstName: "Zoé", lastName: "Visiteur" }, competitionRegistrationSnapshot: { organizationId: "club-1", organizationName: "Compagnie historique", licenseNumber: "FFTL-OLD", recordedAt: activity.createdAt }, status: "present", createdAt: activity.createdAt };
  const rulesetSnapshot: ActivityRulesetSnapshot = {
    id: "rules-snapshot-1", courseId: course.id, rulesetId: "ruleset-1", rulesetName: "Test", rulesetVersion: "1", capturedAt: activity.createdAt, createdAt: activity.createdAt,
    configuration: { categories: [{ id: "category-1", code: "C1", name: "Catégorie" }], scoringRules: [{ id: "rule-max", categoryId: "category-1", targetTypeId: "type-1", targetZoneId: "zone-1", result: "hit", points: 10 }, { id: "rule-injured", categoryId: "category-1", targetTypeId: "type-1", targetZoneId: "zone-injured", result: "hit", points: 5 }], targetZones: [{ id: "zone-1", targetTypeId: "type-1", code: "Z1", name: "Zone maximale", order: 1 }, { id: "zone-spot", targetTypeId: "type-1", code: "SP", name: "Spot maximal", order: 2, isSpot: true }, { id: "zone-injured", targetTypeId: "type-1", code: "BL", name: "Blessé", order: 3 }], targetTypes: [{ id: "type-1", code: "T1", name: "Cible", category: "3d" }], shootingFormats: [{ id: "format-1", name: "Format", arrowsPerShootingUnit: 3, stopAfterScoringHit: false, scoreAggregation: "sum", spotCounting: { enabled: false } }] },
  };
  const courseSnapshot: ActivityCourseSnapshot = {
    id: "course-snapshot-1", activityId: activity.id, courseId: course.id, capturedAt: activity.createdAt, createdAt: activity.createdAt,
    course, rulesetSnapshot,
    targets: [{ target: { id: "target-1", activityId: activity.id, courseId: course.id, number: "1", kind: "composite", createdAt: activity.createdAt }, components: components.map((component) => ({ component })), positions: [], componentPositions: [], shootingConfigurations: [] }],
  };
  await withAppTransaction(["activities", "activityCourses", "activityParticipants", "activityCourseSnapshots", "activityRulesetSnapshots"], "readwrite", async (tx) => {
    await Promise.all([
      requestToPromise(tx.objectStore("activities").add(activity)),
      requestToPromise(tx.objectStore("activityCourses").add(course)),
      requestToPromise(tx.objectStore("activityParticipants").add(participant)),
      requestToPromise(tx.objectStore("activityCourseSnapshots").add(courseSnapshot)),
      requestToPromise(tx.objectStore("activityRulesetSnapshots").add(rulesetSnapshot)),
    ]);
  });
  return { activity, course, participant, courseSnapshot };
}


test("V1 Animal Round : les trois flèches restent modifiables et les deux autres deviennent Miss", async () => {
  await resetDatabase();
  const { courseSnapshot } = await seed([
    { id: "component-1", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "component-2", activityTargetId: "target-1", order: 2, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "component-3", activityTargetId: "target-1", order: 3, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
  ]);
  const animalRuleset: ActivityRulesetSnapshot = {
    ...courseSnapshot.rulesetSnapshot!,
    rulesetName: "IFAA Animal Round",
    configuration: {
      ...courseSnapshot.rulesetSnapshot!.configuration,
      targetZones: courseSnapshot.rulesetSnapshot!.configuration.targetZones.map((zone) =>
        zone.id === "zone-1" ? { ...zone, code: "KILL", name: "Kill" }
          : zone.id === "zone-injured" ? { ...zone, code: "WOUND", name: "Wound" }
            : zone
      ),
      shootingFormats: courseSnapshot.rulesetSnapshot!.configuration.shootingFormats!.map((format) => ({
        ...format,
        code: "IFAA_ANIMAL_ROUND",
        name: "Animal Round",
        stopAfterScoringHit: true,
        scoreAggregation: "first_hit" as const,
      })),
    },
  };
  const updatedSnapshot: ActivityCourseSnapshot = { ...courseSnapshot, rulesetSnapshot: animalRuleset };
  await withAppTransaction(["activityCourseSnapshots", "activityRulesetSnapshots"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activityCourseSnapshots").put(updatedSnapshot));
    await requestToPromise(tx.objectStore("activityRulesetSnapshots").put(animalRuleset));
  });
  const sheet = await createScoreSheet({
    activityId: "activity-1",
    courseId: "course-1",
    activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1",
    rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
  });

  await saveShotRecord({
    id: "animal-arrow-1",
    scoreSheetId: sheet.id,
    targetId: "target-1",
    targetComponentId: "component-1",
    shotNumber: 1,
    result: "hit",
    hitZoneId: "zone-1",
  });
  let records = await listShotRecords(sheet.id);
  assert.deepEqual(records.slice().sort((a, b) => (a.targetComponentId ?? "").localeCompare(b.targetComponentId ?? "")).map((item) => [item.targetComponentId, item.result]), [["component-1", "hit"], ["component-2", "miss"], ["component-3", "miss"]]);

  // Corriger ensuite le rang de la flèche marquante : l'ancien impact devient Miss.
  await saveShotRecord({
    id: records.find((item) => item.targetComponentId === "component-3")!.id,
    scoreSheetId: sheet.id,
    targetId: "target-1",
    targetComponentId: "component-3",
    shotNumber: 1,
    result: "hit",
    hitZoneId: "zone-injured",
  });
  records = await listShotRecords(sheet.id);
  assert.deepEqual(records.slice().sort((a, b) => (a.targetComponentId ?? "").localeCompare(b.targetComponentId ?? "")).map((item) => [item.targetComponentId, item.result]), [["component-1", "miss"], ["component-2", "miss"], ["component-3", "hit"]]);

  await saveShotRecord({
    id: records.find((item) => item.targetComponentId === "component-2")!.id,
    scoreSheetId: sheet.id,
    targetId: "target-1",
    targetComponentId: "component-2",
    shotNumber: 1,
    result: "hit",
    hitZoneId: "zone-1",
  });
  records = await listShotRecords(sheet.id);
  assert.deepEqual(records.slice().sort((a, b) => (a.targetComponentId ?? "").localeCompare(b.targetComponentId ?? "")).map((item) => [item.targetComponentId, item.result]), [["component-1", "miss"], ["component-2", "hit"], ["component-3", "miss"]]);
});

test("V1 compétition : le logo de l'organisateur est conservé comme média référencé par l'activité", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["mediaAssets"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("mediaAssets").put({
      id: "competition-logo",
      fileName: "logo.png",
      mimeType: "image/png",
      sizeBytes: 8,
      blob: new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], { type: "image/png" }),
      createdAt: new Date().toISOString(),
    }));
  });
  const withLogo = await updateCompetitionOrganizerLogo("activity-1", "competition-logo");
  assert.equal(withLogo.organizerLogoMediaAssetId, "competition-logo");
  assert.equal(await deleteUnreferencedMediaAssets(), 0, "le logo utilisé par la compétition ne doit pas être supprimé");
  const withoutLogo = await updateCompetitionOrganizerLogo("activity-1", undefined);
  assert.equal(withoutLogo.organizerLogoMediaAssetId, undefined);
  assert.equal(await deleteUnreferencedMediaAssets(), 1, "un logo devenu orphelin peut être nettoyé");
});



test("V1 feuille de marque : validation visuelle par cible, score nul accepté et validation invalidée après correction", async () => {
  await resetDatabase();
  await seed();
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  const validatedEmptyTarget = await setScoreSheetTargetValidated(sheet.id, "target-1", true);
  assert.deepEqual(validatedEmptyTarget.validatedTargetIds, ["target-1"]);
  assert.equal(validatedEmptyTarget.scoreTotal, undefined, "la validation visuelle ne force pas de saisie de flèche");
  assert.equal(calculateTargetScore("first_hit", [{ lane: { id: "empty-lane" }, shots: [] }], () => 0), 0, "une cible sans flèche vaut zéro");
  await saveShotRecord({
    id: "target-validation-shot", scoreSheetId: sheet.id, targetId: "target-1",
    targetComponentId: "component-1", shotNumber: 1, result: "miss",
  });
  const afterShotEdit = (await getAllRecords("scoreSheets")).find((item) => item.id === sheet.id)!;
  assert.deepEqual(afterShotEdit.validatedTargetIds, [], "toute modification de tir retire la validation visuelle de la cible concernée");
  const revalidated = await setScoreSheetTargetValidated(sheet.id, "target-1", true);
  assert.deepEqual(revalidated.validatedTargetIds, ["target-1"]);
  await deleteShotRecord("target-validation-shot");
  const afterDelete = (await getAllRecords("scoreSheets")).find((item) => item.id === sheet.id)!;
  assert.deepEqual(afterDelete.validatedTargetIds, [], "la suppression d'un tir invalide également la cible");
  await assert.rejects(setScoreSheetTargetValidated(sheet.id, "target-absent", true), /n'existe pas dans l'instantané/);
});

test("V1 compétition : ajout d'un compétiteur avant le départ et verrouillage ensuite", async () => {
  await resetDatabase();
  localValues.set("archers", JSON.stringify([
    { id: "archer-new", firstName: "Camille", lastName: "Test", recordStatus: "complete" },
    { id: "archer-new-2", firstName: "Alex", lastName: "Test", recordStatus: "complete" },
  ]));
  const activity: Activity = {
    id: "competition-enrollment",
    title: "Compétition test",
    type: "competition",
    status: "planned",
    startsAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    scoringEnabled: true,
    createdAt: new Date().toISOString(),
  };
  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").add(activity));
  });

  const participant = await addArcherToActivity(activity.id, "archer-new");
  assert.equal(participant.archerProfileId, "archer-new");
  assert.equal(participant.status, "registered");
  assert.equal(participant.identitySnapshot?.firstName, "Camille");
  assert.equal(participant.competitionRegistrationSnapshot, undefined);

  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").put({
      ...activity,
      status: "in_progress",
    }));
  });
  await assert.rejects(
    addArcherToActivity(activity.id, "archer-new-2"),
    /compétition a commencé ou est clôturée/,
  );
});

test("V1 compétition : club et licence sont figés sur la feuille et verrouillés au départ", async () => {
  await resetDatabase();
  await seed();
  const startsAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
  await withAppTransaction(
    ["activities", "activityParticipants", "organizations", "memberships", "licenses"],
    "readwrite",
    async (tx) => {
      const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
      await requestToPromise(tx.objectStore("activities").put({ ...activity, startsAt, status: "planned" }));
      const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
      await requestToPromise(tx.objectStore("activityParticipants").put({
        ...participant,
        archerProfileId: "archer-profile-1",
        visitorIdentity: undefined,
      }));
      await requestToPromise(tx.objectStore("organizations").add({
        id: "club-1", name: "Compagnie historique", countryCode: "FR", organizationType: "club",
        isActive: true, createdAt: new Date().toISOString(),
      }));
      await requestToPromise(tx.objectStore("memberships").add({
        id: "membership-1", archerProfileId: "archer-profile-1", organizationId: "club-1",
        status: "active", startDate: "2020-01-01", createdAt: new Date().toISOString(),
      }));
      await requestToPromise(tx.objectStore("licenses").add({
        id: "license-1", membershipId: "membership-1", federationId: "fed-fftl",
        number: "FFTL-12345", status: "active", startDate: "2020-01-01", createdAt: new Date().toISOString(),
      }));
    },
  );

  const participant = await updateCompetitionParticipantRegistration("activity-1", "participant-1", {
    organizationId: "club-1",
    licenseNumber: "FFTL-12345",
    updatedByPersonId: "organizer-1",
  });
  assert.equal(participant.competitionRegistrationSnapshot?.organizationId, "club-1");
  assert.equal(participant.competitionRegistrationSnapshot?.organizationName, "Compagnie historique");
  assert.equal(participant.competitionRegistrationSnapshot?.licenseNumber, "FFTL-12345");
  assert.equal(participant.competitionRegistrationSnapshot?.recordedAt, "2026-01-01T00:00:00.000Z");
  assert.ok(participant.competitionRegistrationSnapshot?.lastUpdatedAt);
  assert.equal(participant.competitionRegistrationSnapshot?.lastUpdatedByPersonId, "organizer-1");

  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  assert.deepEqual(sheet.competitionRegistrationSnapshot, participant.competitionRegistrationSnapshot);

  await withAppTransaction(["manualPelotonScoreSheets"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("manualPelotonScoreSheets").add({
      id: "manual-sheet-1", entryKey: "manual-sheet-1", activityId: "activity-1", pelotonId: "peloton-1",
      courseId: "course-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
      shootingFormatId: "format-1", scoringCategoryId: "category-1", status: "draft",
      marker: { displayName: "Marqueur", identityReference: "marker-1" },
      countermarker: { displayName: "Contre-marqueur", identityReference: "counter-1" },
      operatorPersonId: "organizer-1", validatorPersonId: "organizer-1",
      rows: [{
        id: "manual-row-1", activityParticipantId: "participant-1",
        archerIdentity: { firstName: "Zoé", lastName: "Visiteur" },
        competitionRegistrationSnapshot: participant.competitionRegistrationSnapshot,
        entries: [],
      }],
      createdAt: new Date().toISOString(),
    }));
  });
  await withAppTransaction(["licenses"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("licenses").add({
      id: "license-2", membershipId: "membership-1", federationId: "fed-fftl",
      number: "FFTL-67890", status: "active", startDate: "2020-01-01", createdAt: new Date().toISOString(),
    }));
  });
  const correctedParticipant = await updateCompetitionParticipantRegistration("activity-1", "participant-1", {
    organizationId: "club-1",
    licenseNumber: "FFTL-67890",
    updatedByPersonId: "organizer-1",
  });
  assert.equal(correctedParticipant.competitionRegistrationSnapshot?.licenseNumber, "FFTL-67890");
  assert.equal((await getAllRecords("scoreSheets"))[0].competitionRegistrationSnapshot?.licenseNumber, "FFTL-67890");
  assert.equal((await getAllRecords("manualPelotonScoreSheets"))[0].rows[0].competitionRegistrationSnapshot?.licenseNumber, "FFTL-67890");

  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, status: "in_progress" }));
  });
  await assert.rejects(
    updateCompetitionParticipantRegistration("activity-1", "participant-1", {
      organizationId: "club-1", licenseNumber: "FFTL-12345", updatedByPersonId: "organizer-1",
    }),
    /verrouillées : la compétition a commencé/,
  );
  assert.equal((await getAllRecords("scoreSheets"))[0].competitionRegistrationSnapshot?.licenseNumber, "FFTL-67890");
});


test("V1 calcul : une ancienne règle de points attachée à la zone SPOT est ignorée", async () => {
  await resetDatabase();
  const { courseSnapshot } = await seed();
  const legacySnapshot: ActivityCourseSnapshot = {
    ...courseSnapshot,
    rulesetSnapshot: {
      ...courseSnapshot.rulesetSnapshot!,
      configuration: {
        ...courseSnapshot.rulesetSnapshot!.configuration,
        scoringRules: [
          ...courseSnapshot.rulesetSnapshot!.configuration.scoringRules,
          { id: "legacy-spot-score", categoryId: "category-1", targetTypeId: "type-1", targetZoneId: "zone-spot", result: "hit", points: 50 },
        ],
      },
    },
  };
  const summary = calculateTrainingScoreSummary(legacySnapshot, "format-1", "category-1", [{
    id: "legacy-spot-hit", scoreSheetId: "legacy-sheet", targetId: "target-1",
    targetComponentId: "component-1", shotNumber: 1, result: "hit", hitZoneId: "zone-spot",
    isSpot: true, createdAt: "2026-01-01T00:00:00.000Z",
  }]);
  assert.equal(summary.scoreTotal, 0, "une zone SPOT ne doit jamais contribuer au score sportif");
  assert.equal(summary.spotCount, 1, "le spot reste compté séparément");
});

test("V1 entraînement : le service refuse une flèche sans cible dans les trois modes", async () => {
  for (const activityType of ["individual_training", "collective_training", "open_training"] as const) {
    await resetDatabase();
    const { activity } = await seed();
    await withAppTransaction(["activities"], "readwrite", async (tx) => {
      await requestToPromise(tx.objectStore("activities").put({ ...activity, type: activityType }));
    });
    const sheet = await createScoreSheet({
      activityId: activity.id, courseId: "course-1", activityParticipantId: "participant-1",
      courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
      shootingFormatId: "format-1", scoringCategoryId: "category-1",
    });

    await assert.rejects(saveShotRecord({
      id: `training-shot-without-target-${activityType}`, scoreSheetId: sheet.id, shotNumber: 1, result: "miss",
    }), /doit être rattachée à une cible/, activityType);
    assert.equal((await listShotRecords(sheet.id)).length, 0, `aucune flèche orpheline pour ${activityType}`);
  }
});

test("V1 entraînement : le service recalcule score, spots, cibles et flèches depuis les tirs enregistrés", async () => {
  await resetDatabase();
  const { activity } = await seed();
  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
  });
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await saveShotRecord({
    id: "training-miss", scoreSheetId: sheet.id, targetId: "target-1",
    targetComponentId: "component-1", shotNumber: 1, result: "miss",
  });
  await saveShotRecord({
    id: "training-hit-spot", scoreSheetId: sheet.id, targetId: "target-1",
    targetComponentId: "component-1", shotNumber: 2, result: "hit",
    hitZoneId: "zone-1", isSpot: true,
  });
  await saveShotRecord({
    id: "training-not-shot", scoreSheetId: sheet.id, targetId: "target-1",
    targetComponentId: "component-1", shotNumber: 3, result: "not_shot",
  });

  const savedSummary = await saveScoreSheetSummary(sheet.id, {
    scoreTotal: 10, spotCount: 1, targetsShot: 1, arrowsShot: 2,
  });
  assert.equal(savedSummary.scoreTotal, 10);
  assert.equal(savedSummary.spotCount, 1);
  assert.equal(savedSummary.targetsShot, 1);
  assert.equal(savedSummary.arrowsShot, 2);
  const recalculated = await saveScoreSheetSummary(sheet.id, { scoreTotal: 999, spotCount: 99 });
  assert.equal(recalculated.scoreTotal, 10, "le service recalcule le score depuis les flèches");
  assert.equal(recalculated.spotCount, 1, "le service recalcule les spots depuis les flèches");

  const incomplete = await setScoreSheetEntryStatus(sheet.id, "incomplete");
  assert.equal(incomplete.scoreTotal, 10);
  assert.equal(incomplete.targetsShot, 1);
  assert.equal(incomplete.arrowsShot, 2);

  const completed = await setScoreSheetEntryStatus(sheet.id, "completed");
  assert.equal(completed.scoreTotal, 10);
  assert.equal(completed.spotCount, 1);
  assert.equal(completed.targetsShot, 1);
  assert.equal(completed.arrowsShot, 2);
  await deleteShotRecord("training-not-shot");
  const invalidated = (await getAllRecords("scoreSheets")).find((item) => item.id === sheet.id)!;
  assert.equal(invalidated.scoreTotal, undefined);
  assert.equal(invalidated.targetsShot, undefined);
  assert.equal(invalidated.arrowsShot, undefined);
});

test("V1 Two-shoot FFTA : le barème de la deuxième flèche suit le rang global entre composants", async () => {
  await resetDatabase();
  const { activity } = await seed([
    { id: "component-1", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "component-2", activityTargetId: "target-1", order: 2, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
  ]);
  await withAppTransaction(["activities", "activityCourseSnapshots", "activityRulesetSnapshots"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    const target = snapshot.targets[0];
    target.positions = [];
    target.componentPositions = [];
    const format = snapshot.rulesetSnapshot!.configuration.shootingFormats![0];
    format.code = "TWO_SHOOT_FFTA";
    format.name = "Two-shoot FFTA";
    snapshot.rulesetSnapshot!.configuration.targetZones.find((zone) => zone.id === "zone-1")!.code = "VITAL_KILL";
    format.arrowsPerShootingUnit = 2;
    format.arrowsMode = "fixed";
    format.stopAfterScoringHit = false;
    format.scoreAggregation = "sum";
    format.additionalRules = {
      maxComponents: 2,
      maxShootingUnits: 2,
      maxTotalArrows: 2,
      shootingUnitArrowDistribution: { singleUnit: 2, multipleUnits: 1 },
    };
    format.arrowScoringOverrides = [{ shotNumber: 2, targetZoneId: "zone-1", points: 15 }];
    snapshot.rulesetSnapshot!.configuration.scoringRules.find((rule) => rule.targetZoneId === "zone-1")!.points = 20;
    await requestToPromise(store.put(snapshot));
    await requestToPromise(tx.objectStore("activityRulesetSnapshots").put(snapshot.rulesetSnapshot!));
  });
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await saveShotRecord({
    id: "ffta-first-component", scoreSheetId: sheet.id, targetId: "target-1",
    targetComponentId: "component-1",
    shotNumber: 1, result: "hit", hitZoneId: "zone-1",
  });
  await saveShotRecord({
    id: "ffta-second-component", scoreSheetId: sheet.id, targetId: "target-1",
    targetComponentId: "component-2",
    shotNumber: 1, result: "hit", hitZoneId: "zone-1",
  });
  const completed = await setScoreSheetEntryStatus(sheet.id, "completed");
  assert.equal(completed.scoreTotal, 35, "20 points pour Flèche 1 et 15 pour Flèche 2");
  assert.equal(completed.arrowsShot, 2);
  assert.equal(completed.targetsShot, 1);
});

test("V1 entraînement : le bilan retient une seule feuille simple par participant et parcours", () => {
  const makeSheet = (id: string, createdAt: string, overrides: Partial<ScoreSheet> = {}): ScoreSheet => ({
    id,
    activityId: "activity-1",
    courseId: "course-1",
    activityParticipantId: "participant-1",
    archerIdentity: { firstName: "Alex", lastName: "Archer" },
    markingRole: "single",
    status: "in_progress",
    createdAt,
    ...overrides,
  });
  const selected = selectCanonicalTrainingScoreSheets([
    makeSheet("older", "2026-01-01T10:00:00.000Z"),
    makeSheet("newer", "2026-01-01T11:00:00.000Z", { scoreTotal: 42, updatedAt: "2026-01-01T12:00:00.000Z" }),
    makeSheet("marker", "2026-01-01T13:00:00.000Z", { markingRole: "marker" }),
    makeSheet("revision", "2026-01-01T14:00:00.000Z", { revisionOfScoreSheetId: "base-sheet" }),
    makeSheet("second-participant", "2026-01-01T09:00:00.000Z", { activityParticipantId: "participant-2" }),
  ]);
  assert.equal(selected.sheets.length, 2);
  assert.equal(selected.duplicateCount, 1);
  assert.equal(selected.sheets.find((sheet) => sheet.activityParticipantId === "participant-1")?.id, "newer");
});

test("V1 Animal Round : le premier impact marquant compte entre tous les composants", () => {
  const firstComponent = { id: "component-1" };
  const secondComponent = { id: "component-2" };
  const thirdComponent = { id: "component-3" };
  const lanes = [
    { lane: firstComponent, shots: [
      { id: "arrow-1", scoreSheetId: "sheet-1", targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss", createdAt: "2026-01-01T00:00:00.000Z" },
    ] },
    { lane: secondComponent, shots: [
      { id: "arrow-2", scoreSheetId: "sheet-1", targetId: "target-1", targetComponentId: "component-2", shotNumber: 1, result: "hit", hitZoneId: "zone-wounded", createdAt: "2026-01-01T00:00:01.000Z" },
    ] },
    { lane: thirdComponent, shots: [
      { id: "arrow-3", scoreSheetId: "sheet-1", targetId: "target-1", targetComponentId: "component-3", shotNumber: 1, result: "hit", hitZoneId: "zone-kill", createdAt: "2026-01-01T00:00:02.000Z" },
    ] },
  ] as const;
  const pointsByZone: Record<string, number> = { "zone-wounded": 14, "zone-kill": 20 };
  const pointsFor = (_lane: typeof firstComponent, shot: ShotRecord) =>
    shot.result === "hit" && shot.hitZoneId ? pointsByZone[shot.hitZoneId] ?? 0 : 0;

  assert.equal(calculateTargetScore("first_hit", lanes, pointsFor), 14);
  assert.equal(calculateTargetLaneScore("first_hit", lanes, secondComponent, pointsFor), 14);
  assert.equal(calculateTargetLaneScore("first_hit", lanes, thirdComponent, pointsFor), 0);
});

test("V1 score cible : first_hit retient la première flèche touchante, pas la mieux notée", () => {
  const lane = { id: "component-1" };
  const shots: ShotRecord[] = [
    { id: "arrow-1", scoreSheetId: "sheet-1", targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "arrow-2", scoreSheetId: "sheet-1", targetId: "target-1", targetComponentId: "component-1", shotNumber: 2, result: "hit", hitZoneId: "zone-wounded", createdAt: "2026-01-01T00:00:01.000Z" },
    { id: "arrow-3", scoreSheetId: "sheet-1", targetId: "target-1", targetComponentId: "component-1", shotNumber: 3, result: "hit", hitZoneId: "zone-kill", createdAt: "2026-01-01T00:00:02.000Z" },
  ];
  const pointsByZone: Record<string, number> = { "zone-wounded": 14, "zone-kill": 20 };
  const pointsFor = (_lane: typeof lane, shot: ShotRecord) =>
    shot.result === "hit" && shot.hitZoneId ? pointsByZone[shot.hitZoneId] ?? 0 : 0;

  assert.equal(calculateTargetScore("first_hit", [{ lane, shots }], pointsFor), 14);
  assert.equal(calculateTargetScore("sum", [{ lane, shots }], pointsFor), 34);
  assert.equal(calculateTargetLaneScore("first_hit", [{ lane, shots }], lane, pointsFor), 14);
  assert.equal(calculateTargetLaneScore("sum", [{ lane, shots }], lane, pointsFor), 34);
  assert.equal(calculateTargetScore("sum", [{ lane, shots: shots.map((shot) => ({ ...shot, isSpot: true })) }], pointsFor), 34, "un spot ne doit jamais ajouter de points au score sportif");

  const otherLane = { id: "component-2" };
  const targetLanes = [
    { lane, shots },
    { lane: otherLane, shots: [{ ...shots[0], id: "other-miss", targetComponentId: "component-2" }, { ...shots[1], id: "other-hit", targetComponentId: "component-2", shotNumber: 2, hitZoneId: "zone-kill" }] },
  ];
  assert.equal(calculateTargetScore("first_hit", targetLanes, pointsFor), 14);
  assert.equal(calculateTargetLaneScore("first_hit", targetLanes, lane, pointsFor), 14);
  assert.equal(calculateTargetLaneScore("first_hit", targetLanes, otherLane, pointsFor), 0);
  const progressionLanes = [
    { lane, shots: [{ ...shots[1], id: "component-one-second-arrow", shotNumber: 2 }] },
    { lane: otherLane, shots: [{ ...shots[2], id: "component-two-first-arrow", shotNumber: 1 }] },
  ];
  assert.equal(calculateTargetScore("first_hit", progressionLanes, pointsFor), 14, "la progression des composantes prime sur le numéro local de flèche");
  assert.equal(calculateTargetLaneScore("first_hit", progressionLanes, lane, pointsFor), 14);
});

test("V1 entraînement : les clôtures et réouvertures sont historisées sans écrasement", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    const store = tx.objectStore("activities");
    const activity = await requestToPromise(store.get("activity-1")) as Activity;
    await requestToPromise(store.put({ ...activity, type: "collective_training", status: "in_progress" }));
  });

  const completed = await completeTrainingActivity("activity-1");
  assert.equal(completed.status, "completed");
  assert.equal(completed.closureHistory?.length, 1);
  assert.ok(completed.closureHistory?.[0].completedAt);
  assert.equal((await completeTrainingActivity("activity-1")).updatedAt, completed.updatedAt, "une double clôture ne crée pas de doublon");

  const reopened = await updateTrainingActivity("activity-1", {
    title: completed.title, description: completed.description, location: completed.location,
    startsAt: completed.startsAt, endsAt: completed.endsAt, status: "in_progress",
    scoringEnabled: completed.scoringEnabled !== false,
  });
  assert.equal(reopened.status, "in_progress");
  assert.ok(reopened.closureHistory?.[0].reopenedAt);
  assert.ok(reopened.closureHistory?.[0].completedAt, "la date de clôture initiale est conservée");

  const completedAgain = await completeTrainingActivity("activity-1");
  assert.equal(completedAgain.closureHistory?.length, 2);
  assert.ok(completedAgain.closureHistory?.[1].completedAt);

  await assert.rejects(updateTrainingActivity("activity-1", {
    title: completedAgain.title, description: completedAgain.description, location: completedAgain.location,
    startsAt: completedAgain.startsAt, endsAt: completedAgain.endsAt, status: "cancelled",
    scoringEnabled: completedAgain.scoringEnabled !== false,
  }), /doit d'abord être réouvert/);

  await resetDatabase();
  await seed();
  await assert.rejects(completeTrainingActivity("activity-1"), /Seul un entraînement/);
});


test("V1 feuille : une date d'activité modifiée exige un nouvel instantané de règlement", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityRulesetSnapshots"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({
      ...activity,
      type: "collective_training",
      startsAt: "2027-01-01T10:00:00.000Z",
    }));
    const snapshot = await requestToPromise(tx.objectStore("activityRulesetSnapshots").get("rules-snapshot-1")) as ActivityRulesetSnapshot;
    await requestToPromise(tx.objectStore("activityRulesetSnapshots").put({
      ...snapshot,
      activityDate: "2026-01-01",
      scoringRuleValidity: "complete",
    }));
  });
  await assert.rejects(createMissingTrainingScoreSheets("activity-1", "course-1"), /date de l'activité a changé depuis l'instantané/);
  await assert.rejects(createScoreSheet({
    activityId: "activity-1",
    courseId: "course-1",
    activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1",
    rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
  }), /date de l'activité a changé depuis l'instantané/);
  assert.equal((await getAllRecords("scoreSheets")).length, 0);
});

test("V1 entraînement : désactiver la saisie bloque création, modification et clôture des feuilles", async () => {
  await resetDatabase();
  await seed();
  const sheet = await createScoreSheet({
    activityId: "activity-1",
    courseId: "course-1",
    activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1",
    rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1",
    scoringCategoryId: "category-1",
  });
  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training", scoringEnabled: false }));
  });

  await assert.rejects(createMissingTrainingScoreSheets("activity-1", "course-1"), /saisie des scores est désactivée/);
  await assert.rejects(saveShotRecord({
    id: "disabled-shot",
    scoreSheetId: sheet.id,
    shotNumber: 1,
    targetId: "target-1",
    targetComponentId: "component-1",
    result: "hit",
    hitZoneId: "zone-1",
    isSpot: false,
  }), /saisie des scores est désactivée/);
  await assert.rejects(saveScoreSheetSummary(sheet.id, { scoreTotal: 10, spotCount: 0 }), /saisie des scores est désactivée/);
  await assert.rejects(setScoreSheetEntryStatus(sheet.id, "completed"), /saisie des scores est désactivée/);
});

test("V1 entraînement : les feuilles restent créables et modifiables après la clôture", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    const store = tx.objectStore("activities");
    const activity = await requestToPromise(store.get("activity-1")) as Activity;
    await requestToPromise(store.put({ ...activity, type: "collective_training", status: "in_progress" }));
  });

  await completeTrainingActivity("activity-1");
  const [sheet] = await createMissingTrainingScoreSheets("activity-1", "course-1");
  assert.ok(sheet, "une feuille manquante peut être créée après la clôture");

  const shot = {
    id: "after-closure-shot",
    scoreSheetId: sheet.id,
    shotNumber: 1,
    result: "hit" as const,
    isSpot: false,
    targetId: "target-1",
    targetComponentId: "component-1",
    hitZoneId: "zone-1",
  };
  await saveShotRecord(shot);
  await setScoreSheetEntryStatus(sheet.id, "completed");
  await saveShotRecord({ ...shot, notes: "Correction après clôture" });
  await saveScoreSheetSummary(sheet.id, { scoreTotal: 12, spotCount: 1 });

  const savedSheet = (await getAllRecords("scoreSheets")).find((item) => item.id === sheet.id)!;
  assert.equal(savedSheet.status, "completed");
  assert.equal(savedSheet.scoreTotal, 10, "le service recalcule les points depuis la zone réellement enregistrée");
  assert.equal(savedSheet.spotCount, 0, "un spot non coché ne doit pas être ajouté au total");
  assert.equal(savedSheet.targetsShot, 1);
  assert.equal(savedSheet.arrowsShot, 1);
  assert.equal((await listShotRecords(sheet.id))[0].notes, "Correction après clôture");
});


test("V1 : chaque spot exige le score maximal de la flèche, sans quota par composant", async () => {
  await resetDatabase();
  await seed([
    { id: "component-1", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "component-2", activityTargetId: "target-1", order: 2, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "component-3", activityTargetId: "target-1", order: 3, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
  ]);
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    const formats = snapshot.rulesetSnapshot!.configuration.shootingFormats ?? [];
    const format = formats[0];
    assert.ok(format, "le format de tir du snapshot doit exister");
    format.spotCounting.enabled = false;
    await requestToPromise(store.put(snapshot));
  });

  await assert.rejects(saveShotRecord({
    id: "arrow-over-format-limit", scoreSheetId: sheet.id, shotNumber: 4,
    targetId: "target-1", targetComponentId: "component-1",
    result: "hit", hitZoneId: "zone-1",
  }), /maximum 3 flèche/);

  await assert.rejects(saveShotRecord({
    id: "spot-used-as-scoring-zone", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-3",
    result: "hit", hitZoneId: "zone-spot",
  }), /information séparée/);

  await saveShotRecord({
    id: "first-spot", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-1",
    result: "hit", hitZoneId: "zone-1", isSpot: true,
  });
  await saveShotRecord({
    id: "second-spot-same-component", scoreSheetId: sheet.id, shotNumber: 2,
    targetId: "target-1", targetComponentId: "component-1",
    result: "hit", hitZoneId: "zone-1", isSpot: true,
  });
  await assert.rejects(saveShotRecord({
    id: "injured-spot", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-2",
    result: "hit", hitZoneId: "zone-injured", isSpot: true,
  }), /score maximal/);
  await saveShotRecord({
    id: "spot-second-component", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-2",
    result: "hit", hitZoneId: "zone-1", isSpot: true,
  });
  await assert.rejects(saveShotRecord({
    id: "miss-spot", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-3",
    result: "miss", isSpot: true,
  }), /spot doit correspondre à un impact/);
  await assert.rejects(saveShotRecord({
    id: "spot-without-target", scoreSheetId: sheet.id, shotNumber: 1,
    result: "hit", hitZoneId: "zone-1", isSpot: true,
  }), /associé à une cible/);
  await assert.rejects(saveShotRecord({
    id: "spot-without-component", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", result: "hit", hitZoneId: "zone-1", isSpot: true,
  }), /composant physique/);
  assert.equal((await listShotRecords(sheet.id)).filter((shot) => shot.isSpot).length, 3);
});
test("V1 visiteur : suppression après clôture limitée à ses données temporaires", async () => {
  await resetDatabase();
  await seed();
  const visitorSheet: ScoreSheet = {
    id: "visitor-sheet", activityId: "activity-1", courseId: "course-1",
    activityParticipantId: "participant-1",
    archerIdentity: { firstName: "Zoé", lastName: "Visiteur" },
    markingRole: "single", status: "completed", createdAt: "2026-01-01T10:00:00.000Z",
  };
  const member: ActivityParticipant = {
    id: "member-participant", activityId: "activity-1", archerProfileId: "member-archer",
    identitySnapshot: { firstName: "Alex", lastName: "Membre" },
    status: "present", createdAt: "2026-01-01T10:00:00.000Z",
  };
  const memberSheet: ScoreSheet = {
    id: "member-sheet", activityId: "activity-1", courseId: "course-1",
    activityParticipantId: member.id, archerProfileId: "member-archer",
    archerIdentity: { firstName: "Alex", lastName: "Membre" },
    markingRole: "single", status: "completed", createdAt: "2026-01-01T10:00:00.000Z",
  };
  await withAppTransaction(["activities", "activityParticipants", "scoreSheets", "shotRecords"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training", status: "in_progress" }));
    await requestToPromise(tx.objectStore("activityParticipants").add(member));
    await requestToPromise(tx.objectStore("scoreSheets").add(visitorSheet));
    await requestToPromise(tx.objectStore("scoreSheets").add(memberSheet));
    await requestToPromise(tx.objectStore("shotRecords").add({ id: "visitor-shot", scoreSheetId: visitorSheet.id, shotNumber: 1, result: "miss", createdAt: "2026-01-01T10:00:00.000Z" }));
    await requestToPromise(tx.objectStore("shotRecords").add({ id: "member-shot", scoreSheetId: memberSheet.id, shotNumber: 1, result: "hit", createdAt: "2026-01-01T10:00:00.000Z" }));
  });
  await assert.rejects(deleteVisitorParticipationData("activity-1", "participant-1"), /après la clôture/);
  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, status: "completed" }));
  });
  await deleteVisitorParticipationData("activity-1", "participant-1");
  await assert.rejects(deleteVisitorParticipationData("activity-1", member.id), /réservée aux visiteurs/);
  assert.equal((await getAllRecords("activityParticipants")).some((item) => item.id === "participant-1"), false);
  assert.equal((await getAllRecords("scoreSheets")).some((item) => item.id === visitorSheet.id), false);
  assert.equal((await getAllRecords("shotRecords")).some((item) => item.id === "visitor-shot"), false);
  assert.equal((await getAllRecords("activityParticipants")).some((item) => item.id === member.id), true);
  assert.equal((await getAllRecords("scoreSheets")).some((item) => item.id === memberSheet.id), true);
  assert.equal((await getAllRecords("shotRecords")).some((item) => item.id === "member-shot"), true);
});
test("V1 entraînement : crée une fiche IndexedDB pour chaque participant actif, y compris les visiteurs", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training", status: "completed" }));
    const participant: ActivityParticipant = {
      id: "participant-archer", activityId: "activity-1", archerProfileId: "archer-profile-1",
      identitySnapshot: { firstName: "Alex", lastName: "Archer" }, status: "present", createdAt: activity.createdAt,
    };
    const withdrawn: ActivityParticipant = {
      id: "participant-withdrawn", activityId: "activity-1",
      visitorIdentity: { firstName: "Sam", lastName: "Absent" },
      identitySnapshot: { firstName: "Sam", lastName: "Absent" }, status: "withdrawn", createdAt: activity.createdAt,
    };
    await requestToPromise(tx.objectStore("activityParticipants").add(participant));
    await requestToPromise(tx.objectStore("activityParticipants").add(withdrawn));
  });
  const created = await createMissingTrainingScoreSheets("activity-1", "course-1");
  assert.equal(created.length, 2);
  assert.equal(created.find((sheet) => sheet.activityParticipantId === "participant-1")?.archerIdentity?.lastName, "Visiteur");
  assert.equal(created.find((sheet) => sheet.activityParticipantId === "participant-archer")?.archerProfileId, "archer-profile-1");
  assert.ok(created.every((sheet) => sheet.status === "in_progress" && sheet.shootingFormatId === "format-1" && sheet.scoringCategoryId === undefined), "une catégorie unique dans le règlement ne doit pas être attribuée implicitement à l'archer");
  assert.deepEqual(await createMissingTrainingScoreSheets("activity-1", "course-1"), []);
  assert.equal((await getAllRecords("scoreSheets")).length, 2);
});

test("V1 entraînement : le numéro de flèche recommence à chaque cible", async () => {
  await resetDatabase();
  await seed();
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    await requestToPromise(store.put({
      ...snapshot,
      targets: [...snapshot.targets, {
        target: { id: "target-2", activityId: "activity-1", courseId: "course-1", number: "2", kind: "simple" as const, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
        components: [], positions: [], componentPositions: [], shootingConfigurations: [],
      }],
    }));
  });
  await saveShotRecord({ id: "shot-target-1", scoreSheetId: sheet.id, targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "hit", hitZoneId: "zone-1" });
  await saveShotRecord({ id: "shot-target-2", scoreSheetId: sheet.id, targetId: "target-2", shotNumber: 1, result: "miss" });
  assert.equal((await listShotRecords(sheet.id)).length, 2);
});

test("lot 4 Ensemble A: feuilles, double marquage, correction, contestation, migration et concurrence", async (t) => {
  await t.test("saisies indépendantes visiteur, tirs, réception concurrente, corrections et contestation append-only", async () => {
    await resetDatabase();
    await seed();
    const input = { activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" };
    const [marker, countermarker] = await createDoubleMarkedScoreSheets(input);
    assert.equal(marker.archerProfileId, undefined);
    assert.equal(marker.archerIdentity?.lastName, "Visiteur");
    assert.equal(marker.counterpartScoreSheetId, countermarker.id);
    await saveShotRecord({ id: "marker-shot", scoreSheetId: marker.id, shotNumber: 1, targetId: "target-1", targetComponentId: "component-1", hitZoneId: "zone-1", result: "hit", isSpot: true });
    await saveShotRecord({ id: "marker-shot", scoreSheetId: marker.id, shotNumber: 1, targetId: "target-1", targetComponentId: "component-1", hitZoneId: "zone-1", result: "hit", isSpot: true, notes: "Confirmé" });
    await saveShotRecord({ id: "marker-not-shot", scoreSheetId: marker.id, shotNumber: 2, result: "not_shot" });
    assert.equal((await listShotRecords(marker.id)).length, 2);
    await setScoreSheetEntryStatus(marker.id, "incomplete");
    await setScoreSheetEntryStatus(marker.id, "in_progress");
    await saveScoreSheetSummary(marker.id, { scoreTotal: 10, spotCount: 1 });
    await saveScoreSheetSummary(countermarker.id, { scoreTotal: 10, spotCount: 1 });
    await setScoreSheetEntryStatus(marker.id, "completed");
    await setScoreSheetEntryStatus(countermarker.id, "completed");
    const submissions = await Promise.all([
      submitScoreSheet(marker.id, { scoreTotal: 10, spotCount: 1 }, "organizer-1", "request-marker"),
      submitScoreSheet(countermarker.id, { scoreTotal: 10, spotCount: 1 }, "organizer-2", "request-countermarker"),
    ]);
    assert.deepEqual(submissions.map((item) => item.status).sort(), ["received", "repeat"]);
    assert.equal((await getAllRecords("officialScores")).length, 1);
    assert.equal((await getAllRecords("scoreSheetReceipts")).length, 2);
    const organizerEvents = (await getAllRecords("scoreWorkflowNotifications")).filter((item) => item.type === "submitted_to_organizer");
    assert.equal(organizerEvents.length, 1, "une seule notification organisateur est créée pour la paire concordante");
    assert.deepEqual(organizerEvents[0].scoreSheetIds?.slice().sort(), [marker.id, countermarker.id].sort());
    assert.equal(organizerEvents[0].payload.score, 10);
    assert.equal(organizerEvents[0].payload.spotCount, 1);
    assert.equal(organizerEvents[0].processingStatus, "pending");
    const official = (await getAllRecords("officialScores"))[0];
    await validateOfficialScore(official.id, "organizer-1");
    const correctionResult = await applyOfficialScoreCorrection({ officialScoreId: official.id, officialScore: 8, spotCount: 0, reason: "Décision organisateur documentée", correctedByPersonId: "organizer-1" });
    assert.equal(correctionResult.corrections.length, 2);
    assert.equal((await listScoreCorrections(official.id)).length, 2);
    const dispute = await createScoreDispute({ officialScoreId: official.id, shotRecordId: "marker-shot", filedByPersonId: "archer-1", reason: "Zone contestée" });
    await updateScoreDispute({ id: dispute.id, status: "under_review", actorPersonId: "organizer-1" });
    await applyOfficialScoreCorrection({ officialScoreId: official.id, officialScore: 7, spotCount: 0, reason: "Décision organisateur", correctedByPersonId: "organizer-1" });
    const validated = await validateOfficialScore(official.id, "organizer-1");
    assert.equal(validated.status, "validated");
    assert.equal((await listScoreDisputeEvents(dispute.id)).length, 3);
  });

  await t.test("création avec profil et prévention transactionnelle du doublon participant/parcours", async () => {
    await resetDatabase(); await seed();
    const profileParticipant: ActivityParticipant = { id: "participant-archer", activityId: "activity-1", archerProfileId: "archer-profile-1", identitySnapshot: { firstName: "Alex", lastName: "Archer" }, competitionRegistrationSnapshot: { organizationId: "club-1", organizationName: "Compagnie historique", licenseNumber: "FFTL-12345", recordedAt: "2026-01-01T00:00:00.000Z" }, status: "present", createdAt: "2026-01-01T00:00:00.000Z" };
    await withAppTransaction(["activityParticipants"], "readwrite", (tx) => requestToPromise(tx.objectStore("activityParticipants").add(profileParticipant)));
    const input = { activityId: "activity-1", courseId: "course-1", activityParticipantId: profileParticipant.id, courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" };
    const sheet = await createScoreSheet(input);
    assert.equal(sheet.archerProfileId, "archer-profile-1");
    assert.equal(sheet.archerIdentity?.lastName, "Archer");
    await assert.rejects(createScoreSheet(input), /existe déjà/);
  });

  await t.test("divergence score ou spots bloque la première réception", async () => {
    await resetDatabase(); await seed();
    const [marker, countermarker] = await createDoubleMarkedScoreSheets({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" });
    await saveScoreSheetSummary(marker.id, { scoreTotal: 10, spotCount: 0 });
    await saveScoreSheetSummary(countermarker.id, { scoreTotal: 10, spotCount: 1 });
    await setScoreSheetEntryStatus(marker.id, "completed");
    await setScoreSheetEntryStatus(countermarker.id, "completed");
    assert.equal((await submitScoreSheet(marker.id, { scoreTotal: 10, spotCount: 0 }, "organizer-1")).status, "received");
    assert.equal((await getAllRecords("officialScores")).length, 1);
    assert.equal((await getAllRecords("scoreSheets")).find((item) => item.id === marker.id)?.status, "submitted");
    assert.equal((await submitScoreSheet(countermarker.id, { scoreTotal: 10, spotCount: 1 }, "organizer-1")).status, "divergent");

    await resetDatabase(); await seed();
    const [marker2, countermarker2] = await createDoubleMarkedScoreSheets({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" });
    await saveScoreSheetSummary(marker2.id, { scoreTotal: 10, spotCount: 0 });
    await saveScoreSheetSummary(countermarker2.id, { scoreTotal: 9, spotCount: 0 });
    await setScoreSheetEntryStatus(marker2.id, "completed");
    await setScoreSheetEntryStatus(countermarker2.id, "completed");
    assert.equal((await submitScoreSheet(marker2.id, { scoreTotal: 10, spotCount: 0 }, "organizer-1")).status, "received");
    assert.equal((await submitScoreSheet(countermarker2.id, { scoreTotal: 9, spotCount: 0 }, "organizer-1")).status, "divergent");
  });

  await t.test("une réception divergente ultérieure conserve la première réception", async () => {
    await resetDatabase(); await seed();
    const [marker, countermarker] = await createDoubleMarkedScoreSheets({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" });
    await saveScoreSheetSummary(marker.id, { scoreTotal: 10, spotCount: 1 });
    await saveScoreSheetSummary(countermarker.id, { scoreTotal: 10, spotCount: 1 });
    await setScoreSheetEntryStatus(marker.id, "completed");
    await setScoreSheetEntryStatus(countermarker.id, "completed");
    const first = await submitScoreSheet(marker.id, { scoreTotal: 10, spotCount: 1 }, "organizer-1", "first-reception");
    assert.equal(first.status, "received");
    // Simule une ancienne instance écrivant encore dans le magasin après réception.
    await withAppTransaction(["scoreSheets"], "readwrite", async (tx) => {
      const store = tx.objectStore("scoreSheets");
      const current = await requestToPromise(store.get(countermarker.id)) as import("@/lib/models").ScoreSheet;
      await requestToPromise(store.put({ ...current, scoreTotal: 12 }));
    });
    const second = await submitScoreSheet(countermarker.id, { scoreTotal: 12, spotCount: 1 }, "organizer-1", "second-reception");
    assert.equal(second.status, "divergent");
    assert.equal((await getAllRecords("officialScores")).length, 1);
    assert.equal((await getAllRecords("officialScores"))[0].sportingScore, 10);
    assert.deepEqual((await getAllRecords("scoreSheetReceipts")).map((receipt) => receipt.disposition).sort(), ["divergent", "first_received"]);
    assert.equal((await getAllRecords("scoreSheets")).length, 2);
    await assert.rejects(validateOfficialScore((await getAllRecords("officialScores"))[0].id, "organizer-1"), /procédure de résolution/);
    const receipts = await getAllRecords("scoreSheetReceipts");
    const dispute = (await getAllRecords("competitionScoreDisputes"))[0];
    const [resolutionRace, closureRace] = await Promise.allSettled([
      resolveScoreSheetDivergence({ officialScoreId: receipts[0].officialScoreId, selectedReceiptId: receipts.find((receipt) => receipt.disposition === "first_received")!.id, reason: "La première réception est confirmée", resolvedByPersonId: "organizer-1" }),
      updateScoreDispute({ id: dispute.id, status: "resolved", actorPersonId: "organizer-1", decision: "Clôture concurrente" }),
    ]);
    assert.equal(resolutionRace.status, "fulfilled");
    assert.equal(closureRace.status, "rejected");
    const resolution = (resolutionRace as PromiseFulfilledResult<Awaited<ReturnType<typeof resolveScoreSheetDivergence>>>).value;
    assert.equal(resolution.officialScore.sportingScore, 10);
    assert.equal((await validateOfficialScore(resolution.officialScore.id, "organizer-1")).status, "validated");
    assert.equal((await getAllRecords("scoreSheetReceiptResolutions")).length, 1);
  });

  await t.test("migration actuelle LocalStorage conserve les données et résout un componentIndex non ambigu", async () => {
    await resetDatabase(); await seed();
    const raw = JSON.stringify([{ id: "legacy-sheet", activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", status: "completed", scoreEntries: [{ id: "legacy-shot", targetId: "target-1", componentIndex: 0, shotNumber: 1, result: "hit", spot: true, updatedAt: "2026-01-02T00:00:00.000Z" }, { id: "legacy-shot-2", targetId: "target-1", shotNumber: 2, result: "miss" }] }]);
    localValues.set("archery-manager-score-sheets", raw);
    const result = await migrateLegacyScoreSheets();
    assert.equal(result.status, "imported");
    assert.equal(result.importedSheets, 1);
    assert.equal(result.importedShots, 2);
    const shot = (await getAllRecords("shotRecords"))[0];
    assert.equal(shot.targetComponentId, "component-1");
    assert.equal(shot.isSpot, true);
    assert.equal(shot.componentIndex, 0);
    assert.equal((await getAllRecords("scoreSheets"))[0].courseSnapshotId, "course-snapshot-1");
    assert.equal(localStorageMock.getItem("archery-manager-score-sheets"), raw);
    assert.equal((await migrateLegacyScoreSheets()).status, "already_migrated");
  });

  await t.test("une nouvelle version de la clé LocalStorage est relue sans écraser les feuilles déjà importées", async () => {
    await resetDatabase(); await seed();
    await withAppTransaction(["activityParticipants"], "readwrite", (tx) => requestToPromise(tx.objectStore("activityParticipants").add({ id: "participant-2", activityId: "activity-1", visitorIdentity: { firstName: "Autre", lastName: "Copie" }, identitySnapshot: { firstName: "Autre", lastName: "Copie" }, status: "present", createdAt: "2026-01-01T00:00:00.000Z" })));
    const first = JSON.stringify([{ id: "legacy-first", activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", archerIdentity: { firstName: "Ancien", lastName: "Nom" }, scoreEntries: [] }]);
    localValues.set("archery-manager-score-sheets", first);
    const firstResult = await migrateLegacyScoreSheets();
    assert.equal(firstResult.status, "imported");
    const changed = JSON.stringify([
      { id: "legacy-first", activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", archerIdentity: { firstName: "Modifié", lastName: "Nom" }, scoreEntries: [] },
      { id: "legacy-second", activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-2", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", archerIdentity: { firstName: "Autre", lastName: "Copie" }, scoreEntries: [] },
    ]);
    localValues.set("archery-manager-score-sheets", changed);
    const result = await migrateLegacyScoreSheets();
    assert.equal(result.status, "incomplete");
    assert.equal(result.conflictingSheets, 1);
    assert.equal(result.importedSheets, 1);
    const records = await getAllRecords("scoreSheets");
    assert.equal(records.length, 2);
    assert.equal(records.find((item) => item.id === "legacy-first")?.archerIdentity?.firstName, "Ancien");
    assert.equal(localStorageMock.getItem("archery-manager-score-sheets"), changed);
  });

  await t.test("componentIndex ambigu est préservé et ne valide pas le marqueur de migration", async () => {
    await resetDatabase();
    await seed([
      { id: "component-a", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "component-b", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    ]);
    localValues.set("archery-manager-score-sheets", JSON.stringify([{ id: "ambiguous-sheet", activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", scoreEntries: [{ id: "ambiguous-shot", targetId: "target-1", componentIndex: 0, shotNumber: 1, result: "hit" }] }]));
    const result = await migrateLegacyScoreSheets();
    assert.equal(result.status, "incomplete");
    assert.equal(result.unresolvedShots, 1);
    const shot = await getAllRecords("shotRecords").then((records) => records[0]);
    assert.equal(shot.componentIndex, 0);
    assert.equal(shot.targetComponentId, undefined);
    assert.equal((await migrateLegacyScoreSheets()).status, "incomplete", "re-run is safe and does not claim completion");
    assert.equal(localStorageMock.getItem("archery-manager-score-sheets") !== null, true);
  });

  await t.test("reprise: un composant devenu résoluble complète uniquement le champ manquant", async () => {
    await resetDatabase();
    await seed([
      { id: "component-a", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "component-b", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    ]);
    const raw = JSON.stringify([{ id: "retry-sheet", activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", scoreEntries: [{ id: "retry-shot", targetId: "target-1", componentIndex: 0, shotNumber: 1, result: "hit", notes: "source" }] }]);
    localValues.set("archery-manager-score-sheets", raw);
    assert.equal((await migrateLegacyScoreSheets()).status, "incomplete");
    await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
      const store = tx.objectStore("activityCourseSnapshots");
      const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
      const target = snapshot.targets[0];
      await requestToPromise(store.put({ ...snapshot, targets: [{ ...target, components: [target.components[0]] }] }));
    });
    assert.equal((await migrateLegacyScoreSheets()).status, "imported");
    const shot = (await getAllRecords("shotRecords"))[0];
    assert.equal(shot.targetComponentId, "component-a");
    assert.equal(shot.componentIndex, 0);
    assert.equal(shot.notes, "source");
    assert.equal((await migrateLegacyScoreSheets()).status, "already_migrated");
  });

  await t.test("migration: ne reprend jamais le format ou la catégorie du parcours mutable", async () => {
    await resetDatabase(); await seed();
    await withAppTransaction(["activityCourses"], "readwrite", async (tx) => {
      const store = tx.objectStore("activityCourses");
      const course = await requestToPromise(store.get("course-1")) as ActivityCourse;
      await requestToPromise(store.put({ ...course, shootingFormatId: "format-1", scoringCategoryId: "category-1" }));
    });
    const raw = JSON.stringify([{
      id: "legacy-without-historical-format", activityId: "activity-1", courseId: "course-1",
      activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1",
      rulesetSnapshotId: "rules-snapshot-1", scoreEntries: [],
    }]);
    localValues.set("archery-manager-score-sheets", raw);
    const result = await migrateLegacyScoreSheets();
    assert.equal(result.status, "incomplete");
    assert.equal(result.unresolvedSheets, 1);
    assert.match(result.issues.join(" "), /format ou catégorie absent du snapshot historique/);
    assert.equal((await getAllRecords("scoreSheets")).length, 0);
    assert.equal((await getAllRecords("metadata")).some((record) => record.key === "score-sheets-local-storage-to-indexeddb-v1"), false);
  });

  await t.test("collision de tir: une feuille différente ne remplace jamais le tir IndexedDB", async () => {
    await resetDatabase(); await seed();
    const source = JSON.stringify([{ id: "collision-sheet", activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", scoreEntries: [{ id: "collision-shot", targetId: "target-1", shotNumber: 1, result: "hit" }] }]);
    localValues.set("archery-manager-score-sheets", source);
    await withAppTransaction(["shotRecords"], "readwrite", (tx) => requestToPromise(tx.objectStore("shotRecords").add({ id: "collision-shot", scoreSheetId: "another-sheet", shotNumber: 1, targetId: "target-1", result: "miss", isSpot: false, createdAt: "2026-01-01T00:00:00.000Z" })));
    const result = await migrateLegacyScoreSheets();
    assert.equal(result.status, "incomplete");
    assert.equal(result.conflictingShots, 1);
    assert.equal((await getAllRecords("shotRecords"))[0].result, "miss");
    assert.equal((await getAllRecords("metadata")).some((record) => record.key === "score-sheets-local-storage-to-indexeddb-v1"), false);
  });
});

test("V1 règlement : les périodes de validité sont inclusives et vérifiées", () => {
  assert.equal(isDateWithinValidityPeriod("2026-01-01", "2026-01-01", "2026-12-31"), true);
  assert.equal(isDateWithinValidityPeriod("2026-12-31", "2026-01-01", "2026-12-31"), true);
  assert.equal(isDateWithinValidityPeriod("2025-12-31", "2026-01-01"), false);
  assert.equal(isDateWithinValidityPeriod("2027-01-01", undefined, "2026-12-31"), false);
  assert.equal(isDateWithinValidityPeriod("2026-02-30"), false);
});

test("V1 règlement : un règlement hors période ne peut pas être associé au parcours", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["rulesets", "rulesetCategories", "targetTypes", "targetZones", "scoringRules"], "readwrite", async (tx) => {
    await Promise.all([
      requestToPromise(tx.objectStore("rulesets").add({ id: "ruleset-future", name: "Règlement futur", type: "official", status: "active", version: "2", effectiveFrom: "2027-01-01", effectiveTo: "2027-12-31", createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("rulesetCategories").add({ id: "category-future", rulesetId: "ruleset-future", code: "F1", name: "Catégorie future", isActive: true, createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("targetTypes").add({ id: "type-future", code: "TF", name: "Cible future", category: "3d", createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("targetZones").add({ id: "zone-future", targetTypeId: "type-future", code: "ZF", name: "Zone future", order: 1, createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("scoringRules").add({ id: "rule-future", rulesetId: "ruleset-future", categoryId: "category-future", targetTypeId: "type-future", targetZoneId: "zone-future", points: 10, createdAt: "2026-01-01T00:00:00.000Z" })),
    ]);
  });
  await assert.rejects(associateRulesetWithCourse("course-1", "ruleset-future", "category-future"), /pas valide à la date prévue/);
});

test("V1 règlement : deux barèmes simultanément valides pour la même zone sont refusés", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["rulesets", "rulesetCategories", "targetTypes", "targetZones", "scoringRules"], "readwrite", async (tx) => {
    await Promise.all([
      requestToPromise(tx.objectStore("rulesets").add({ id: "ruleset-overlap", name: "Règlement chevauchant", type: "official", status: "active", version: "1", createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("rulesetCategories").add({ id: "category-overlap", rulesetId: "ruleset-overlap", code: "O1", name: "Catégorie", isActive: true, createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("targetTypes").add({ id: "type-overlap", code: "TO", name: "Cible", category: "3d", createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("targetZones").add({ id: "zone-overlap", targetTypeId: "type-overlap", code: "ZO", name: "Zone", order: 1, createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("scoringRules").add({ id: "rule-overlap-a", rulesetId: "ruleset-overlap", categoryId: "category-overlap", targetTypeId: "type-overlap", targetZoneId: "zone-overlap", points: 10, effectiveFrom: "2025-01-01", effectiveTo: "2026-12-31", createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("scoringRules").add({ id: "rule-overlap-b", rulesetId: "ruleset-overlap", categoryId: "category-overlap", targetTypeId: "type-overlap", targetZoneId: "zone-overlap", points: 15, effectiveFrom: "2026-01-01", effectiveTo: "2027-12-31", createdAt: "2026-01-01T00:00:00.000Z" })),
    ]);
  });
  await assert.rejects(associateRulesetWithCourse("course-1", "ruleset-overlap", "category-overlap"), /Plusieurs barèmes sont valides simultanément/);
});

test("lot 4 Ensemble A bis: snapshots de règlement conservent les dates de validité", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["rulesets", "rulesetCategories", "targetTypes", "targetZones", "scoringRules"], "readwrite", async (tx) => {
    await Promise.all([
      requestToPromise(tx.objectStore("rulesets").add({ id: "ruleset-1", name: "Règlement", type: "official", status: "active", version: "1", createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("rulesetCategories").add({ id: "category-1", rulesetId: "ruleset-1", code: "C1", name: "Catégorie", isActive: true, createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("targetTypes").add({ id: "type-1", code: "T1", name: "Cible", category: "3d", createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("targetZones").add({ id: "zone-1", targetTypeId: "type-1", code: "Z1", name: "Zone", order: 1, createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("scoringRules").add({ id: "rule-1", rulesetId: "ruleset-1", categoryId: "category-1", targetTypeId: "type-1", targetZoneId: "zone-1", points: 11, effectiveFrom: "2025-01-01", effectiveTo: "2026-12-31", createdAt: "2026-01-01T00:00:00.000Z" })),
      requestToPromise(tx.objectStore("scoringRules").add({ id: "rule-future", rulesetId: "ruleset-1", categoryId: "category-1", targetTypeId: "type-1", targetZoneId: "zone-1", points: 25, effectiveFrom: "2027-01-01", effectiveTo: "2027-12-31", createdAt: "2026-01-01T00:00:00.000Z" })),
    ]);
  });
  const snapshot = await associateRulesetWithCourse("course-1", "ruleset-1", "category-1");
  assert.equal(hasCompleteScoringRuleValidity(snapshot), true);
  assert.equal(snapshot.activityDate, "2026-01-01");
  assert.equal(snapshot.configuration.scoringRules.length, 1);
  assert.equal(snapshot.configuration.scoringRules[0].id, "rule-1");
  assert.equal(snapshot.configuration.scoringRules[0].effectiveFrom, "2025-01-01");
  assert.equal(snapshot.configuration.scoringRules[0].effectiveTo, "2026-12-31");
  await withAppTransaction(["scoringRules", "activityRulesetSnapshots"], "readwrite", async (tx) => {
    const source = await requestToPromise(tx.objectStore("scoringRules").get("rule-1")) as Record<string, unknown>;
    await requestToPromise(tx.objectStore("scoringRules").put({ ...source, effectiveFrom: undefined, effectiveTo: undefined }));
  });
  const persisted = (await getAllRecords("activityRulesetSnapshots")).find((item) => item.id === snapshot.id)!;
  assert.equal(persisted.configuration.scoringRules[0].effectiveFrom, "2025-01-01");
  assert.equal(persisted.configuration.scoringRules[0].effectiveTo, "2026-12-31");
  assert.equal(hasCompleteScoringRuleValidity({ ...persisted, scoringRuleValidity: undefined }), false);
  assert.equal(hasCompleteScoringRuleValidity({ ...persisted, scoringRuleValidity: "unknown_legacy" }), false);
  assert.equal(hasCompleteScoringRuleValidity({ ...persisted, activityDate: undefined, scoringRuleValidity: "complete" }), false);
  assert.equal(hasCompleteScoringRuleValidity({ ...persisted, activityDate: "2026-02-30", scoringRuleValidity: "complete" }), false);
});

test("lot 4 Ensemble A bis: requestId atomique et contestations multiples", async () => {
  await resetDatabase(); await seed();
  const input = { activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" };
  const [first, second] = await createDoubleMarkedScoreSheets({ ...input, markerPersonId: "actor", countermarkerPersonId: "actor-2" });
  await Promise.all([first, second].map(async (sheet) => { await saveScoreSheetSummary(sheet.id, { scoreTotal: 7, spotCount: 1 }); await setScoreSheetEntryStatus(sheet.id, "completed"); }));
  const concurrent = await Promise.all([
    submitScoreSheet(first.id, { scoreTotal: 7, spotCount: 1 }, "organizer", "same-request", "actor"),
    submitScoreSheet(first.id, { scoreTotal: 7, spotCount: 1 }, "organizer", "same-request", "actor"),
  ]);
  assert.deepEqual(concurrent.map((item) => item.status).sort(), ["received", "repeat"]);
  assert.equal((await getAllRecords("scoreSheetReceipts")).length, 1);
  await assert.rejects(submitScoreSheet(first.id, { scoreTotal: 7, spotCount: 1 }, "someone-else", "same-request", "actor"), /Collision de requestId/);
  await assert.rejects(submitScoreSheet(first.id, { scoreTotal: 8, spotCount: 1 }, "organizer", "same-request", "actor"), /Collision de requestId/);
  await assert.rejects(submitScoreSheet(second.id, { scoreTotal: 7, spotCount: 1 }, "organizer", "same-request", "actor"), /Collision de requestId/);
  const official = (await getAllRecords("officialScores"))[0];
  await validateOfficialScore(official.id, "organizer");
  const a = await createScoreDispute({ officialScoreId: official.id, filedByPersonId: "archer", reason: "Premier litige" });
  await createScoreDispute({ officialScoreId: official.id, filedByPersonId: "archer", reason: "Second litige" });
  const originalSheetsBeforeDecision = await getAllRecords("scoreSheets");
  await updateScoreDispute({ id: a.id, status: "under_review", actorPersonId: "organizer" });
  await assert.rejects(updateScoreDispute({ id: a.id, status: "resolved", actorPersonId: "organizer", decision: "Trop tôt" }), /après validation/);
  await assert.rejects(applyOfficialScoreCorrection({ officialScoreId: official.id, officialScore: 6, reason: " ", correctedByPersonId: "organizer" }), /motif/);
  await applyOfficialScoreCorrection({ officialScoreId: official.id, officialScore: 6, spotCount: 0, reason: "Décision commune", correctedByPersonId: "organizer" });
  assert.equal((await getAllRecords("officialScores"))[0].status, "disputed", "la proposition n'est pas encore validée");
  assert.equal((await getAllRecords("competitionScoreDisputes")).filter((item) => item.officialScoreId === official.id && item.status !== "resolved" && item.status !== "rejected" && item.status !== "withdrawn").length, 2);
  const [validatedRace, closureRace] = await Promise.allSettled([
    validateOfficialScore(official.id, "organizer"),
    updateScoreDispute({ id: a.id, status: "resolved", actorPersonId: "organizer", decision: "Tentative concurrente" }),
  ]);
  assert.equal(validatedRace.status, "fulfilled");
  assert.equal(closureRace.status, "rejected");
  assert.equal((await getAllRecords("officialScores"))[0].status, "validated");
  assert.equal((await getAllRecords("competitionScoreDisputes")).filter((item) => item.officialScoreId === official.id && item.status === "resolved").length, 2);
  assert.deepEqual(await getAllRecords("scoreSheets"), originalSheetsBeforeDecision, "la décision de l'organisateur ne touche pas aux fiches sources");
  assert.ok((await listScoreWorkflowNotifications("actor")).some((item) => item.type === "organizer_decision" && item.payload.reason === "Décision commune"));
  assert.ok((await listScoreWorkflowNotifications("actor-2")).some((item) => item.type === "organizer_decision" && item.payload.reason === "Décision commune"));
  await createScoreDispute({ officialScoreId: official.id, filedByPersonId: "archer", reason: "Litige avec divergence" });
  await withAppTransaction(["scoreSheetReceipts"], "readwrite", (tx) => requestToPromise(tx.objectStore("scoreSheetReceipts").add({ id: "pending-divergence", requestId: "pending-request", officialScoreId: official.id, scoreSheetId: first.id, receivedByPersonId: "organizer", sportingScore: 8, spotCount: 1, disposition: "divergent", receivedAt: new Date().toISOString() })));
  const receipt = (await getAllRecords("scoreSheetReceipts")).find((item) => item.id === "pending-divergence")!;
  await resolveScoreSheetDivergence({ officialScoreId: official.id, selectedReceiptId: receipt.id, reason: "Divergence traitée séparément", resolvedByPersonId: "organizer" });
  assert.equal((await getAllRecords("officialScores"))[0].status, "disputed", "la résolution de réception ne clôt pas une contestation ouverte");
  await validateOfficialScore(official.id, "organizer");
  assert.equal((await getAllRecords("officialScores"))[0].status, "validated");
});

test("lot 4 Ensemble A bis: création concurrente de la même paire reste atomique", async () => {
  await resetDatabase(); await seed();
  const input = { activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" };
  const results = await Promise.allSettled([createDoubleMarkedScoreSheets(input), createDoubleMarkedScoreSheets(input)]);
  assert.equal(results.filter((item) => item.status === "fulfilled").length, 1);
  assert.equal(results.filter((item) => item.status === "rejected").length, 1);
  assert.equal((await getAllRecords("scoreSheets")).length, 2);
});

test("lot 4 Ensemble A ter: nouvelle ronde conjointe append-only, concordance puis validation organisateur", async () => {
  await resetDatabase(); await seed();
  const [marker, countermarker] = await createDoubleMarkedScoreSheets({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", markerPersonId: "marker-person", countermarkerPersonId: "counter-person" });
  await saveShotRecord({ id: "original-marker-shot", scoreSheetId: marker.id, shotNumber: 1, result: "not_shot", isSpot: false }, "marker-person");
  await saveScoreSheetSummary(marker.id, { scoreTotal: 10, spotCount: 1 }); await saveScoreSheetSummary(countermarker.id, { scoreTotal: 9, spotCount: 0 });
  await setScoreSheetEntryStatus(marker.id, "completed"); await setScoreSheetEntryStatus(countermarker.id, "completed");
  assert.equal((await submitScoreSheet(marker.id, { scoreTotal: 10, spotCount: 1 }, "organizer", "initial-marker", "marker-person")).status, "received");
  assert.equal((await submitScoreSheet(countermarker.id, { scoreTotal: 9, spotCount: 0 }, "organizer", "initial-counter", "counter-person")).status, "divergent");
  assert.ok((await listScoreWorkflowNotifications("marker-person")).some((item) => item.type === "divergence_opened"));
  assert.ok((await listScoreWorkflowNotifications("counter-person")).some((item) => item.type === "divergence_opened"));
  const dispute = (await getAllRecords("competitionScoreDisputes"))[0];
  const [revisedMarker, revisedCountermarker] = await createDisputeRevisionPair({ officialScoreId: (await getAllRecords("officialScores"))[0].id, disputeId: dispute.id, correctionRoundId: "round-1" });
  const clonedShot = (await listShotRecords(revisedMarker.id))[0];
  assert.ok(clonedShot && clonedShot.id !== "original-marker-shot");
  await assert.rejects(saveScoreSheetSummary(revisedMarker.id, { scoreTotal: 12, spotCount: 2 }, "counter-person"), /responsable/);
  await saveShotRecord({ ...clonedShot, notes: "révisé" }, "marker-person");
  assert.equal((await listShotRecords(marker.id))[0].notes, undefined, "la fiche initiale reste inchangée");
  await saveScoreSheetSummary(revisedMarker.id, { scoreTotal: 12, spotCount: 2 }, "marker-person");
  await saveScoreSheetSummary(revisedCountermarker.id, { scoreTotal: 12, spotCount: 2 }, "counter-person");
  await setScoreSheetEntryStatus(revisedMarker.id, "completed", "marker-person");
  await setScoreSheetEntryStatus(revisedCountermarker.id, "completed", "counter-person");
  await assert.rejects(saveScoreSheetSummary(revisedMarker.id, { scoreTotal: 12, spotCount: 2 }, "counter-person"), /responsable/);
  const revisedReceipts = await Promise.all([
    submitScoreSheet(revisedMarker.id, { scoreTotal: 12, spotCount: 2 }, "organizer", "revision-marker", "marker-person"),
    submitScoreSheet(revisedCountermarker.id, { scoreTotal: 12, spotCount: 2 }, "organizer", "revision-counter", "counter-person"),
  ]);
  assert.ok(revisedReceipts.some((item) => item.status === "pending_validation"));
  const revisedOrganizerEvents = (await getAllRecords("scoreWorkflowNotifications")).filter((item) => item.type === "submitted_to_organizer");
  assert.equal(revisedOrganizerEvents.length, 1, "la paire corrigée concordante est également transmise à l'organisateur");
  assert.deepEqual(revisedOrganizerEvents[0].scoreSheetIds?.slice().sort(), [revisedMarker.id, revisedCountermarker.id].sort());
  assert.equal(revisedOrganizerEvents[0].payload.score, 12);
  assert.equal(revisedOrganizerEvents[0].payload.spotCount, 2);
  assert.ok((await listScoreWorkflowNotifications("marker-person")).some((item) => item.type === "revision_requested"));
  assert.ok((await listScoreWorkflowNotifications("counter-person")).some((item) => item.type === "revision_received"));
  assert.equal((await getAllRecords("officialScores"))[0].status, "disputed");
  assert.equal((await getAllRecords("competitionScoreDisputes"))[0].status, "open");
  assert.equal((await getAllRecords("scoreSheets")).length, 4);
  assert.equal((await getAllRecords("scoreSheetReceipts")).length, 4, "les réceptions originales et corrigées restent chacune historisées");
  assert.equal((await getAllRecords("officialScores")).length, 1);
  const final = await validateOfficialScore((await getAllRecords("officialScores"))[0].id, "organizer");
  assert.equal(final.status, "validated"); assert.equal(final.officialScore, 12); assert.equal(final.spotCount, 2);
  assert.equal(final.sportingScore, 10, "le score initial reste identifiable");
  assert.equal((await getAllRecords("competitionScoreDisputes"))[0].status, "resolved");
  assert.equal((await getAllRecords("scoreSheetReceiptResolutions")).length, 1);
  assert.ok((await listScoreWorkflowNotifications("marker-person")).some((item) => item.type === "final_validated"));
  assert.ok((await listScoreWorkflowNotifications("counter-person")).some((item) => item.type === "final_validated"));
});

test("lot 4 Ensemble A ter: incompatibilité historique rejette sans écrire de reçu", async () => {
  for (const mismatch of ["courseSnapshotId", "rulesetSnapshotId", "shootingFormatId", "scoringCategoryId", "role", "counterpart", "officialSources", "officialActivity", "officialParticipant", "officialCourse", "officialFormat", "officialCategory"] as const) {
    await resetDatabase(); await seed();
    const [marker, countermarker] = await createDoubleMarkedScoreSheets({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" });
    await saveScoreSheetSummary(marker.id, { scoreTotal: 10, spotCount: 1 }); await saveScoreSheetSummary(countermarker.id, { scoreTotal: 10, spotCount: 1 });
    await setScoreSheetEntryStatus(marker.id, "completed"); await setScoreSheetEntryStatus(countermarker.id, "completed");
    await submitScoreSheet(marker.id, { scoreTotal: 10, spotCount: 1 }, "organizer", `first-${mismatch}`);
    await withAppTransaction(["scoreSheets", "officialScores"], "readwrite", async (tx) => {
      const store = tx.objectStore("scoreSheets");
      const sheet = await requestToPromise(store.get(countermarker.id)) as import("@/lib/models").ScoreSheet;
      if (mismatch === "courseSnapshotId") await requestToPromise(store.put({ ...sheet, courseSnapshotId: "other-course-snapshot" }));
      if (mismatch === "rulesetSnapshotId") await requestToPromise(store.put({ ...sheet, rulesetSnapshotId: "other-rules-snapshot" }));
      if (mismatch === "shootingFormatId") await requestToPromise(store.put({ ...sheet, shootingFormatId: "other-format" }));
      if (mismatch === "scoringCategoryId") await requestToPromise(store.put({ ...sheet, scoringCategoryId: "other-category" }));
      if (mismatch === "role") await requestToPromise(store.put({ ...sheet, markingRole: "marker" }));
      if (mismatch === "counterpart") await requestToPromise(store.put({ ...sheet, counterpartScoreSheetId: "wrong-sheet" }));
      if (mismatch === "officialSources") {
        const official = (await requestToPromise(tx.objectStore("officialScores").getAll()) as import("@/lib/models").OfficialScore[])[0];
        await requestToPromise(tx.objectStore("officialScores").put({ ...official, sourceScoreSheetIds: ["alien-marker", "alien-countermarker"] }));
      }
      if (mismatch.startsWith("official")) {
        const official = (await requestToPromise(tx.objectStore("officialScores").getAll()) as import("@/lib/models").OfficialScore[])[0];
        if (mismatch === "officialActivity") await requestToPromise(tx.objectStore("officialScores").put({ ...official, activityId: "other-activity" }));
        if (mismatch === "officialParticipant") await requestToPromise(tx.objectStore("officialScores").put({ ...official, activityParticipantId: "other-participant" }));
        if (mismatch === "officialCourse") await requestToPromise(tx.objectStore("officialScores").put({ ...official, courseId: "other-course" }));
        if (mismatch === "officialFormat") await requestToPromise(tx.objectStore("officialScores").put({ ...official, shootingFormatId: "other-format" }));
        if (mismatch === "officialCategory") await requestToPromise(tx.objectStore("officialScores").put({ ...official, scoringCategoryId: "other-category" }));
      }
    });
    const before = { sheets: await getAllRecords("scoreSheets"), receipts: await getAllRecords("scoreSheetReceipts"), officials: await getAllRecords("officialScores") };
    await assert.rejects(submitScoreSheet(countermarker.id, { scoreTotal: 10, spotCount: 1 }, "organizer", `second-${mismatch}`));
    assert.deepEqual({ sheets: await getAllRecords("scoreSheets"), receipts: await getAllRecords("scoreSheetReceipts"), officials: await getAllRecords("officialScores") }, before, `${mismatch} rejection is atomic`);
  }
});

test("lot 4 Ensemble A ter: les nouvelles fiches restent en divergence si elles diffèrent ou si une seule est reçue", async () => {
  for (const revisedValues of [[10, 1, 10, 2], [10, 1, 11, 1]] as const) {
    await resetDatabase(); await seed();
    const [marker, countermarker] = await createDoubleMarkedScoreSheets({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1", markerPersonId: "m", countermarkerPersonId: "c" });
    await saveScoreSheetSummary(marker.id, { scoreTotal: 7, spotCount: 0 }); await saveScoreSheetSummary(countermarker.id, { scoreTotal: 8, spotCount: 0 });
    await setScoreSheetEntryStatus(marker.id, "completed"); await setScoreSheetEntryStatus(countermarker.id, "completed");
    await submitScoreSheet(marker.id, { scoreTotal: 7, spotCount: 0 }, "organizer", "base-m", "m");
    await submitScoreSheet(countermarker.id, { scoreTotal: 8, spotCount: 0 }, "organizer", "base-c", "c");
    const official = (await getAllRecords("officialScores"))[0]; const dispute = (await getAllRecords("competitionScoreDisputes"))[0];
    const [r1, r2] = await createDisputeRevisionPair({ officialScoreId: official.id, disputeId: dispute.id, correctionRoundId: `round-${revisedValues[0]}-${revisedValues[2]}` });
    await saveScoreSheetSummary(r1.id, { scoreTotal: revisedValues[0], spotCount: revisedValues[1] }, "m");
    await saveScoreSheetSummary(r2.id, { scoreTotal: revisedValues[2], spotCount: revisedValues[3] }, "c");
    await setScoreSheetEntryStatus(r1.id, "completed", "m"); await setScoreSheetEntryStatus(r2.id, "completed", "c");
    assert.equal((await submitScoreSheet(r1.id, { scoreTotal: revisedValues[0], spotCount: revisedValues[1] }, "organizer", "rev-m", "m")).status, "revision_received");
    await assert.rejects(validateOfficialScore(official.id, "organizer"), /procédure de résolution/);
    assert.equal((await getAllRecords("officialScores"))[0].status, "disputed");
    assert.equal((await getAllRecords("officialScores"))[0].pendingResolution, undefined);
    assert.equal((await getAllRecords("competitionScoreDisputes")).find((item) => item.id === dispute.id)?.status, "open");
    assert.equal((await submitScoreSheet(r2.id, { scoreTotal: revisedValues[2], spotCount: revisedValues[3] }, "organizer", "rev-c", "c")).status, "divergent");
    assert.equal((await getAllRecords("officialScores"))[0].status, "disputed");
    assert.equal((await getAllRecords("officialScores"))[0].pendingResolution, undefined);
    const nextRound = await createDisputeRevisionPair({ officialScoreId: official.id, disputeId: dispute.id, correctionRoundId: `retry-${revisedValues[0]}-${revisedValues[2]}` });
    assert.equal(nextRound[0].revisionNumber, 2);
    assert.equal(nextRound[1].revisionNumber, 2);
  }
});


test("V1 entraînement libre : le parcours commun est verrouillé après clôture", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityCourses", "targetTypes"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training", status: "in_progress" }));
    const course = await requestToPromise(tx.objectStore("activityCourses").get("course-1")) as ActivityCourse;
    await requestToPromise(tx.objectStore("activityCourses").put({ ...course, targetMode: "open", targetCount: undefined }));
    await requestToPromise(tx.objectStore("targetTypes").put({
      id: "type-1", code: "T1", name: "Cible", category: "3d", createdAt: activity.createdAt,
    }));
  });

  await saveActivityTarget({
    id: "target-1", activityId: "activity-1", courseId: "course-1",
    number: "1", name: "Cible 1", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  await withAppTransaction(["activities"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, status: "completed" }));
  });

  await assert.rejects(saveActivityTarget({
    id: "target-2", activityId: "activity-1", courseId: "course-1",
    number: "2", name: "Cible 2", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  }), /verrouillé après la clôture/);
  const updatedCourse = (await getAllRecords("activityCourses")).find((item) => item.id === "course-1");
  assert.equal(updatedCourse?.validatedTargetCount, undefined);
  assert.equal(updatedCourse?.targetCountValidatedAt, undefined);
});


test("V1 entraînement individuel Open sans saisie de scores : la clôture ne réclame pas de feuille", async () => {
  await resetDatabase();
  const { activity, course } = await seed();
  await withAppTransaction(["activities", "activityCourses"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").put({
      ...activity, type: "individual_training", status: "in_progress", scoringEnabled: false,
    }));
    await requestToPromise(tx.objectStore("activityCourses").put({ ...course, targetMode: "open", targetCount: undefined }));
  });
  const completed = await completeTrainingActivity(activity.id);
  assert.equal(completed.status, "completed");
});

test("V1 entraînement individuel Open : le marqueur valide le nombre final de cibles de la feuille", async () => {
  await resetDatabase();
  const { activity, course, participant } = await seed();
  await withAppTransaction(["activities", "activityCourses", "activityTargets", "targetTypes"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training", status: "in_progress" }));
    await requestToPromise(tx.objectStore("activityCourses").put({ ...course, targetMode: "open", targetCount: undefined }));
    await requestToPromise(tx.objectStore("targetTypes").put({
      id: "type-1", code: "T1", name: "Cible", category: "3d", createdAt: activity.createdAt,
    }));
  });
  await saveActivityTarget({
    id: "target-1", activityId: activity.id, courseId: course.id,
    number: "1", name: "Cible 1", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  const sheets = await createMissingTrainingScoreSheets(activity.id, course.id);
  assert.equal(sheets.length, 1);
  const sheet = sheets[0];
  await saveShotRecord({ id: "individual-open-shot", scoreSheetId: sheet.id, targetId: "target-1", shotNumber: 1, result: "miss" });
  await assert.rejects(setScoreSheetEntryStatus(sheet.id, "completed"), /nombre final de cibles doit être validé/);
  await assert.rejects(completeTrainingActivity(activity.id), /nombre final de cibles sur chaque feuille/);
  await assert.rejects(updateTrainingActivity(activity.id, {
    title: "Entraînement Open", startsAt: activity.startsAt, status: "completed", scoringEnabled: true,
  }), /nombre final de cibles sur chaque feuille/);
  const validated = await setScoreSheetTargetCountValidated(sheet.id, 1);
  assert.equal(validated.validatedTargetCount, 1);
  const completedSheets = await completeTrainingScoreSheets(activity.id, course.id);
  assert.equal(completedSheets.length, 1);
  assert.equal(completedSheets[0].targetsShot, 1);
  const completedActivity = await completeTrainingActivity(activity.id);
  assert.equal(completedActivity.status, "completed");
});

test("V1 entraînement libre collectif : parcours partagé et validation unique du nombre final commun", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityCourses", "activityParticipants", "targetTypes"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training", status: "in_progress" }));
    const course = await requestToPromise(tx.objectStore("activityCourses").get("course-1")) as ActivityCourse;
    await requestToPromise(tx.objectStore("activityCourses").put({ ...course, targetMode: "open", targetCount: undefined }));
    await requestToPromise(tx.objectStore("targetTypes").put({
      id: "type-1", code: "T1", name: "Cible", category: "3d", createdAt: activity.createdAt,
    }));
    await requestToPromise(tx.objectStore("activityParticipants").add({
      id: "participant-2", activityId: "activity-1",
      visitorIdentity: { firstName: "Camille", lastName: "Archer" },
      identitySnapshot: { firstName: "Camille", lastName: "Archer" },
      status: "present", createdAt: activity.createdAt,
    }));
    await requestToPromise(tx.objectStore("activityParticipants").add({
      id: "participant-withdrawn", activityId: "activity-1",
      visitorIdentity: { firstName: "Noé", lastName: "Retiré" },
      identitySnapshot: { firstName: "Noé", lastName: "Retiré" },
      status: "withdrawn", createdAt: activity.createdAt,
    }));
  });

  await saveActivityTarget({
    id: "target-1", activityId: "activity-1", courseId: "course-1",
    number: "1", name: "Cible 1", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  const sheets = await createMissingTrainingScoreSheets("activity-1", "course-1");
  assert.equal(sheets.length, 2);
  const early = sheets.find((sheet) => sheet.activityParticipantId === "participant-1")!;
  const full = sheets.find((sheet) => sheet.activityParticipantId === "participant-2")!;
  const withdrawnSheet: ScoreSheet = {
    ...early, id: "withdrawn-sheet", entryKey: "withdrawn-test-entry",
    activityParticipantId: "participant-withdrawn",
    archerIdentity: { firstName: "Noé", lastName: "Retiré" }, status: "in_progress",
  };
  await withAppTransaction(["scoreSheets"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("scoreSheets").put(withdrawnSheet));
  });

  await saveShotRecord({ id: "early-shot", scoreSheetId: early.id, targetId: "target-1", shotNumber: 1, result: "miss" });
  await saveShotRecord({ id: "full-shot-1", scoreSheetId: full.id, targetId: "target-1", shotNumber: 1, result: "miss" });

  // L'ajout d'une cible au parcours Open actualise l'instantané commun de toutes les feuilles existantes.
  await saveActivityTarget({
    id: "target-2", activityId: "activity-1", courseId: "course-1",
    number: "2", name: "Cible 2", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  let course = (await getAllRecords("activityCourses")).find((item) => item.id === "course-1")!;
  let saved = await getAllRecords("scoreSheets");
  const activeSheets = saved.filter((sheet) => sheet.activityParticipantId === early.activityParticipantId || sheet.activityParticipantId === full.activityParticipantId);
  assert.equal(activeSheets.length, 2);
  assert.ok(activeSheets.every((sheet) => sheet.courseSnapshotId === course.configurationSnapshotId));
  const sharedSnapshot = (await getAllRecords("activityCourseSnapshots")).find((item) => item.id === course.configurationSnapshotId)!;
  assert.equal(sharedSnapshot.targets.length, 2);

  await saveShotRecord({ id: "full-shot-2", scoreSheetId: full.id, targetId: "target-2", shotNumber: 1, result: "miss" });
  await saveActivityTarget({
    id: "target-3", activityId: "activity-1", courseId: "course-1",
    number: "3", name: "Cible 3", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  await assert.rejects(setScoreSheetEntryStatus(early.id, "completed"), /nombre final de cibles doit être validé/);
  const earlyWithIndividualCount = await setScoreSheetTargetCountValidated(early.id, 3);
  assert.equal(earlyWithIndividualCount.validatedTargetCount, 3);
  await saveShotRecord({ id: "early-shot-3", scoreSheetId: early.id, targetId: "target-3", shotNumber: 1, result: "miss" });
  const earlyCompletedBeforeClosure = await setScoreSheetEntryStatus(early.id, "completed");
  assert.equal(earlyCompletedBeforeClosure.status, "completed");

  await assert.rejects(completeTrainingActivity("activity-1"), /nombre final commun de cibles/);
  await assert.rejects(updateTrainingActivity("activity-1", {
    title: "Test", startsAt: "2026-01-01T00:00:00.000Z", status: "completed", scoringEnabled: true,
  }), /nombre final commun de cibles/);
  await validateOpenTrainingTargetCount("course-1", 2);
  await saveActivityTarget({
    id: "target-4", activityId: "activity-1", courseId: "course-1",
    number: "4", name: "Cible 4 ajoutée après une première validation", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  assert.equal((await getAllRecords("activityCourses")).find((item) => item.id === "course-1")?.validatedTargetCount, undefined, "ajouter une cible invalide l'ancienne validation commune");
  await assert.rejects(completeTrainingActivity("activity-1"), /nombre final commun de cibles/);
  await validateOpenTrainingTargetCount("course-1", 2);
  const completedActivity = await completeTrainingActivity("activity-1");
  assert.equal(completedActivity.status, "completed");

  course = (await getAllRecords("activityCourses")).find((item) => item.id === "course-1")!;
  saved = await getAllRecords("scoreSheets");
  assert.ok(saved.filter((sheet) => sheet.activityId === "activity-1").every((sheet) => sheet.courseSnapshotId === course.configurationSnapshotId));
  assert.equal(course.validatedTargetCount, 2);
  assert.ok(course.targetCountValidatedAt);
  const finalSnapshot = (await getAllRecords("activityCourseSnapshots")).find((item) => item.id === course.configurationSnapshotId)!;
  assert.equal(finalSnapshot.course.validatedTargetCount, 2);
  assert.equal(finalSnapshot.targets.length, 4);
  assert.equal(finalSnapshot.course.validatedTargetCount, 2, "le nombre final peut être inférieur aux cibles ajoutées au parcours");

  const earlyCompleted = await setScoreSheetEntryStatus(early.id, "completed");
  assert.equal(earlyCompleted.validatedTargetCount, 3);
  const batch = await completeTrainingScoreSheets("activity-1", "course-1");
  assert.equal(batch.length, 1);
  assert.equal(batch[0].id, full.id);
  assert.equal(batch[0].validatedTargetCount, undefined);

  saved = await getAllRecords("scoreSheets");
  assert.equal(saved.find((sheet) => sheet.id === "withdrawn-sheet")?.status, "in_progress", "une fiche d'un participant retiré n'est pas validée en bloc");
  assert.equal(saved.find((sheet) => sheet.id === early.id)?.validatedTargetCount, 3);
  assert.equal(saved.find((sheet) => sheet.id === full.id)?.validatedTargetCount, undefined);

  await saveShotRecord({ id: "early-shot-2", scoreSheetId: early.id, targetId: "target-2", shotNumber: 1, result: "miss" });
  await assert.rejects(saveShotRecord({ id: "early-shot-4", scoreSheetId: early.id, targetId: "target-4", shotNumber: 1, result: "miss" }), /au-delà du nombre final validé/);
  assert.equal((await getAllRecords("scoreSheets")).find((sheet) => sheet.id === early.id)?.validatedTargetCount, 3);
  await deleteShotRecord("early-shot-2");
  assert.equal((await getAllRecords("scoreSheets")).find((sheet) => sheet.id === early.id)?.validatedTargetCount, 3);
});

test("V1 rapport entraînement : les fiches des participants retirés ne masquent pas les fiches manquantes", () => {
  const makeSheet = (id: string, activityParticipantId: string): ScoreSheet => ({
    id,
    activityId: "activity-report",
    courseId: "course-report",
    activityParticipantId,
    markingRole: "single",
    status: "completed",
    createdAt: "2026-12-22T10:00:00.000Z",
    updatedAt: "2026-12-22T10:00:00.000Z",
  } as ScoreSheet);

  const selection = selectCanonicalTrainingScoreSheets([
    makeSheet("sheet-active-1", "participant-active-1"),
    makeSheet("sheet-active-2", "participant-active-2"),
    makeSheet("sheet-withdrawn", "participant-withdrawn"),
  ], ["participant-active-1", "participant-active-2"]);

  assert.equal(selection.sheets.length, 2);
  assert.deepEqual(selection.sheets.map((sheet) => sheet.id).sort(), ["sheet-active-1", "sheet-active-2"]);
  assert.equal(selection.duplicateCount, 0);
});


test("V1 organisations : migration IndexedDB, création, modification et historique des affiliations", async () => {
  await resetDatabase();
  localValues.set("organizations", JSON.stringify([
    { id: "org-vincennes", name: "Compagnie personnalisée", countryCode: "FR", organizationType: "compagnie_arc", isActive: true, createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "org-custom", name: "Club historique", countryCode: "FR", organizationType: "club", isActive: true, createdAt: "2026-01-02T00:00:00.000Z" },
  ]));
  localValues.set("organizationFederationAffiliations", JSON.stringify([
    { id: "aff-legacy", organizationId: "org-custom", federationId: "fed-fftl", startDate: "2024-09-01", status: "active", createdAt: "2024-09-01T00:00:00.000Z" },
  ]));

  await ensureOrganizationDataReady();
  const migrated = await getOrganization("org-vincennes");
  assert.equal(migrated?.name, "Compagnie personnalisée", "les données locales personnalisées priment sur la référence de démonstration");
  assert.ok((await getOrganization("org-saint-mande")), "les organisations de référence sont initialisées");
  assert.equal((await listOrganizationAffiliations("org-custom")).length, 1);

  await assert.rejects(createOrganization({
    name: "Code pays invalide", countryCode: "12", organizationType: "club", isActive: true,
  }), /code pays ISO/);
  const created = await createOrganization({
    name: "Nouvelle compagnie", countryCode: "fr", organizationType: "compagnie_arc", isActive: true,
  });
  assert.equal(created.countryCode, "FR");
  assert.equal((await listOrganizations()).some((item) => item.id === created.id), true);

  const changed = await updateOrganization({ ...created, city: "Longjumeau", shortName: "Nouvelle" });
  assert.equal((await getOrganization(created.id))?.city, "Longjumeau");
  assert.equal(changed.shortName, "Nouvelle");

  const affiliation = await addOrganizationAffiliation(created.id, "fed-fftl", "2026-01-15");
  await assert.rejects(addOrganizationAffiliation(created.id, "fed-fftl", "2026-02-01"), /déjà active/);
  await assert.rejects(endOrganizationAffiliation(affiliation.id, "2026-01-14"), /ne peut pas précéder/);
  const correctedDate = await updateOrganizationAffiliationStartDate(affiliation.id, "2026-01-10");
  assert.equal(correctedDate.startDate, "2026-01-10");
  await assert.rejects(updateOrganizationAffiliationStartDate(affiliation.id, "date-invalide"), /date de début est invalide/);
  const ended = await endOrganizationAffiliation(affiliation.id, "2026-02-01");
  assert.equal(ended.status, "ended");
  assert.equal(ended.endDate, "2026-02-01");
  await assert.rejects(updateOrganizationAffiliationStartDate(affiliation.id, "2026-02-02"), /postérieure à la date de fin/);
  assert.equal((await listOrganizationAffiliations(created.id))[0].status, "ended");
  const inactive = await updateOrganization({ ...changed, isActive: false });
  await assert.rejects(addOrganizationAffiliation(inactive.id, "fed-ffta", "2026-03-01"), /organisation inactive/);
  await assert.rejects(updateOrganization({ ...inactive, countryCode: "12" }), /code pays ISO/);
});


test("V1 entraînement : l'organisation organisatrice est liée à l'activité et disponible pour le logo des fiches", async () => {
  await resetDatabase();
  const activity = await createTrainingActivity({
    title: "Entraînement collectif avec organisation",
    type: "collective_training",
    organizationId: "org-vincennes",
    startsAt: "2026-12-22T09:00:00.000Z",
    scoringEnabled: true,
  });
  assert.equal(activity.organizationId, "org-vincennes");
  assert.equal((await getOrganization("org-vincennes"))?.name, "Les Archers du Bois de Vincennes");
  const reassigned = await updateTrainingActivity(activity.id, {
    title: activity.title, description: activity.description, location: activity.location,
    startsAt: activity.startsAt, endsAt: activity.endsAt, status: activity.status,
    scoringEnabled: activity.scoringEnabled, organizationId: "org-saint-mande",
  });
  assert.equal(reassigned.organizationId, "org-saint-mande");
  const independent = await updateTrainingActivity(activity.id, {
    title: reassigned.title, description: reassigned.description, location: reassigned.location,
    startsAt: reassigned.startsAt, endsAt: reassigned.endsAt, status: reassigned.status,
    scoringEnabled: reassigned.scoringEnabled, organizationId: null,
  });
  assert.equal(independent.organizationId, undefined);
  await assert.rejects(createTrainingActivity({
    title: "Organisation inexistante",
    type: "collective_training",
    organizationId: "org-unknown",
    startsAt: "2026-12-22T09:00:00.000Z",
    scoringEnabled: true,
  }), /introuvable ou inactive/);
});


test("V1 médias : le nettoyage conserve les images sélectionnées dans un formulaire non enregistré", async () => {
  await resetDatabase();
  const makeAsset = (id: string) => ({
    id, fileName: `${id}.png`, mimeType: "image/png", sizeBytes: 1,
    blob: new Blob(["x"], { type: "image/png" }), createdAt: new Date().toISOString(),
  });
  await withAppTransaction(["mediaAssets"], "readwrite", async (tx) => {
    await Promise.all([
      requestToPromise(tx.objectStore("mediaAssets").add(makeAsset("staged-image"))),
      requestToPromise(tx.objectStore("mediaAssets").add(makeAsset("orphan-image"))),
    ]);
  });
  const removed = await deleteUnreferencedMediaAssets(["staged-image"]);
  assert.equal(removed, 1);
  const remaining = await getAllRecords("mediaAssets");
  assert.deepEqual(remaining.map((item) => item.id), ["staged-image"]);
});


test("V1 participants : la réinscription d'un archer retiré actualise son heure d'arrivée", async () => {
  await resetDatabase();
  localValues.set("archers", JSON.stringify([
    { id: "archer-returning", firstName: "Alex", lastName: "Retour", recordStatus: "complete" },
  ]));
  await seed();
  const previousArrival = "2026-01-01T08:00:00.000Z";
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training" }));
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    await requestToPromise(tx.objectStore("activityParticipants").put({
      ...participant, archerProfileId: "archer-returning", visitorIdentity: undefined,
      status: "withdrawn", arrivedAt: previousArrival,
    }));
  });
  const restored = await addArcherToActivity("activity-1", "archer-returning");
  assert.equal(restored.status, "present");
  assert.notEqual(restored.arrivedAt, previousArrival);
  assert.ok(restored.arrivedAt);
  const previousReturnArrival = "2026-01-02T08:00:00.000Z";
  await withAppTransaction(["activityParticipants"], "readwrite", async (tx) => {
    const current = await requestToPromise(tx.objectStore("activityParticipants").get(restored.id)) as ActivityParticipant;
    await requestToPromise(tx.objectStore("activityParticipants").put({ ...current, status: "withdrawn", arrivedAt: previousReturnArrival }));
  });
  const presentAgain = await updateActivityParticipantStatus("activity-1", restored.id, "present");
  assert.notEqual(presentAgain.arrivedAt, previousReturnArrival, "un retour à l'état présent reçoit une nouvelle heure d'arrivée");
  await completeTrainingActivity("activity-1");
  await assert.rejects(updateActivityParticipantStatus("activity-1", restored.id, "withdrawn"), /entraînement est clôturé/);
});


test("V1 organisations : la migration ne remplace jamais une organisation déjà enregistrée dans IndexedDB", async () => {
  await resetDatabase();
  await withAppTransaction(["organizations"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("organizations").put({
      id: "org-vincennes", name: "Nom déjà enregistré dans IndexedDB", countryCode: "FR",
      organizationType: "club", isActive: true, createdAt: "2026-01-01T00:00:00.000Z",
    }));
  });
  localValues.set("organizations", JSON.stringify([
    { id: "org-vincennes", name: "Ancienne valeur localStorage", countryCode: "FR", organizationType: "club", isActive: true },
  ]));
  await ensureOrganizationDataReady();
  assert.equal((await getOrganization("org-vincennes"))?.name, "Nom déjà enregistré dans IndexedDB");
});


test("V1 entraînement collectif : un seul parcours commun, sans création ni duplication supplémentaire", async () => {
  await resetDatabase();
  const activity = await createTrainingActivity({
    title: "Entraînement collectif à parcours unique",
    type: "collective_training",
    startsAt: "2026-12-22T09:00:00.000Z",
    scoringEnabled: true,
  });
  const course = await createActivityCourse({
    activityId: activity.id,
    name: "Parcours collectif",
    targetCount: 3,
    targetMode: "fixed",
  });
  await assert.rejects(createActivityCourse({
    activityId: activity.id,
    name: "Deuxième parcours interdit",
    targetCount: 2,
    targetMode: "fixed",
  }), /un seul parcours commun/);
  await assert.rejects(duplicateCourse(course.id), /un seul parcours commun/);
  assert.equal((await getAllRecords("activityCourses")).filter((item) => item.activityId === activity.id).length, 1);
});


test("V1 entraînement collectif : toutes les cibles utilisent le format unique du parcours", async () => {
  await resetDatabase();
  await seed();
  const createdAt = "2026-01-01T00:00:00.000Z";
  await withAppTransaction(["activities", "activityCourses", "activityTargets", "shootingFormats"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training" }));
    await requestToPromise(tx.objectStore("activityTargets").put({
      id: "target-1", activityId: "activity-1", courseId: "course-1", number: "1",
      kind: "simple", targetTypeId: "type-1", createdAt,
    }));
    for (const id of ["format-1", "format-2"]) {
      await requestToPromise(tx.objectStore("shootingFormats").put({
        id, rulesetId: "ruleset-1", code: id, name: id, arrowsPerShootingUnit: 3,
        stopAfterScoringHit: false, scoreAggregation: "sum", spotCounting: { enabled: false },
        isActive: true, createdAt,
      }));
    }
    await requestToPromise(tx.objectStore("shootingFormats").put({
      id: "format-inactive", rulesetId: "ruleset-1", code: "inactive", name: "Format inactif",
      arrowsPerShootingUnit: 3, stopAfterScoringHit: false, scoreAggregation: "sum",
      spotCounting: { enabled: false }, isActive: false, createdAt,
    }));
  });
  const base = {
    activityTargetId: "target-1", arrowsAllowed: 3, createdAt,
  };
  await assert.rejects(saveTargetShootingConfiguration({
    ...base, id: "missing-course-format", shootingFormatId: "format-1",
  }), /Associez d'abord le format de tir unique/);
  await withAppTransaction(["activityCourses"], "readwrite", async (tx) => {
    const course = await requestToPromise(tx.objectStore("activityCourses").get("course-1")) as ActivityCourse;
    await requestToPromise(tx.objectStore("activityCourses").put({ ...course, shootingFormatId: "format-1" }));
  });
  await assert.rejects(saveTargetShootingConfiguration({
    ...base, id: "inactive-format", shootingFormatId: "format-inactive",
  }), /n'est plus actif/);
  await assert.rejects(saveTargetShootingConfiguration({
    ...base, id: "wrong-format", shootingFormatId: "format-2",
  }), /format de tir unique/);
  await assert.rejects(saveTargetShootingConfiguration({
    ...base, id: "per-target-stop-override", shootingFormatId: "format-1", stopAfterScoringHit: true,
  }), /ne peut pas modifier les règles d'arrêt ou d'agrégation/);
  await assert.rejects(saveTargetShootingConfiguration({
    ...base, id: "per-target-aggregation-override", shootingFormatId: "format-1", scoreAggregation: "first_hit",
  }), /ne peut pas modifier les règles d'arrêt ou d'agrégation/);
  await saveTargetShootingConfiguration({
    ...base, id: "matching-format", shootingFormatId: "format-1",
  });
  assert.equal((await getAllRecords("activityTargetShootingConfigurations")).length, 1);
});

test("V1 : le format refuse une cible composée au-delà du nombre maximal de composants", async () => {
  await resetDatabase();
  await seed([
    { id: "component-1", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "component-2", activityTargetId: "target-1", order: 2, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "component-3", activityTargetId: "target-1", order: 3, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
  ]);
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    snapshot.rulesetSnapshot!.configuration.shootingFormats![0].additionalRules = { maxComponents: 2 };
    await requestToPromise(store.put(snapshot));
  });
  await assert.rejects(saveShotRecord({
    id: "too-many-components", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-1",
    result: "hit", hitZoneId: "zone-1",
  }), /maximum 2 composant/);
});

test("V1 : le service refuse les zones hors liste blanche Animal Round et Two-shoot", async () => {
  await resetDatabase();
  await seed();
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    const format = snapshot.rulesetSnapshot!.configuration.shootingFormats![0];
    format.code = "IFAA_ANIMAL_ROUND";
    format.name = "Animal Round";
    snapshot.rulesetSnapshot!.rulesetName = "IFAA Animal Round";
    snapshot.rulesetSnapshot!.configuration.targetZones.find((zone) => zone.id === "zone-injured")!.code = "VITAL_KILL";
    await requestToPromise(store.put(snapshot));
  });
  await assert.rejects(saveShotRecord({
    id: "animal-invalid-zone", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-1",
    result: "hit", hitZoneId: "zone-injured",
  }), /Animal Round autorise uniquement/);

  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    const format = snapshot.rulesetSnapshot!.configuration.shootingFormats![0];
    format.code = "TWO_SHOOT_FFTL";
    format.name = "Two-shoot FFTL";
    snapshot.rulesetSnapshot!.rulesetName = "Règlement FFTL";
    snapshot.rulesetSnapshot!.configuration.targetZones.find((zone) => zone.id === "zone-injured")!.code = "OTHER_ZONE";
    await requestToPromise(store.put(snapshot));
  });
  await assert.rejects(saveShotRecord({
    id: "two-shoot-invalid-zone", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-1",
    result: "hit", hitZoneId: "zone-injured",
  }), /Two-shoot autorise uniquement/);
});

test("V1 : le service interdit toute flèche après le premier impact d'une composante en Animal Round", async () => {
  await resetDatabase();
  await seed([
    { id: "component-1", activityTargetId: "target-1", order: 1, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
    { id: "component-2", activityTargetId: "target-1", order: 2, targetTypeId: "type-1", createdAt: "2026-01-01T00:00:00.000Z" },
  ]);
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    snapshot.rulesetSnapshot!.configuration.shootingFormats![0].stopAfterScoringHit = true;
    await requestToPromise(store.put(snapshot));
  });
  await saveShotRecord({
    id: "animal-first-hit", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-1",
    result: "hit", hitZoneId: "zone-1",
  });
  await assert.rejects(saveShotRecord({
    id: "animal-arrow-after-hit", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-2",
    result: "miss",
  }), /s'arrêter après le premier impact/);
});

test("V1 : les référentiels Animal Round, Two-shoot FFTL et FFTA sont initialisés de façon idempotente", async () => {
  await resetDatabase();
  await ensureTrainingReferenceDataSeeded();
  const firstFormats = await getAllRecords("shootingFormats");
  const animal = firstFormats.find((item) => item.code === "IFAA_ANIMAL_ROUND");
  const fftl = firstFormats.find((item) => item.code === "TWO_SHOOT_FFTL");
  const ffta = firstFormats.find((item) => item.code === "TWO_SHOOT_FFTA");
  assert.ok(animal);
  assert.equal(animal.arrowsPerShootingUnit, 3);
  assert.equal(animal.arrowsMode, "up_to");
  assert.equal(animal.stopAfterScoringHit, true);
  assert.equal(animal.scoreAggregation, "first_hit");
  assert.equal(animal.additionalRules?.maxComponents, 3);
  assert.equal(animal.additionalRules?.maxShootingUnits, 3);
  assert.equal(animal.additionalRules?.maxTotalArrows, 3);
  assert.deepEqual(animal.additionalRules?.shootingUnitArrowDistribution, { singleUnit: 3, multipleUnits: 1 });
  assert.ok(fftl);
  assert.equal(fftl.arrowsPerShootingUnit, 2);
  assert.equal(fftl.scoreAggregation, "sum");
  assert.equal(fftl.stopAfterScoringHit, false);
  assert.equal(fftl.additionalRules?.maxComponents, 2);
  assert.equal(fftl.additionalRules?.maxShootingUnits, 2);
  assert.equal(fftl.additionalRules?.maxTotalArrows, 2);
  assert.deepEqual(fftl.additionalRules?.shootingUnitArrowDistribution, { singleUnit: 2, multipleUnits: 1 });
  assert.ok(ffta);
  assert.equal(ffta.arrowsPerShootingUnit, 2);
  assert.equal(ffta.scoreAggregation, "sum");
  assert.deepEqual(ffta.arrowScoringOverrides, [
    { shotNumber: 2, targetZoneId: "seed-zone-two-vital-kill", points: 15 },
    { shotNumber: 2, targetZoneId: "seed-zone-two-kill", points: 15 },
    { shotNumber: 2, targetZoneId: "seed-zone-two-wounded", points: 10 },
  ]);
  const seededRules = await getAllRecords("scoringRules");
  const fftaRules = seededRules.filter((rule) => rule.rulesetId === ffta.rulesetId);
  assert.equal(fftaRules.find((rule) => rule.targetZoneId === "seed-zone-two-vital-kill")?.points, 20);
  assert.equal(fftaRules.find((rule) => rule.targetZoneId === "seed-zone-two-kill")?.points, 20);
  assert.equal(fftaRules.find((rule) => rule.targetZoneId === "seed-zone-two-wounded")?.points, 15);
  assert.equal(fftaRules.some((rule) => rule.targetZoneId === "seed-zone-spot"), false, "le spot ne possède aucune règle de score");
  assert.equal(seededRules.some((rule) => ["seed-animal-spot", "seed-two-spot", "seed-two-ffta-spot"].includes(rule.id)), false);
  const before = {
    formats: (await getAllRecords("shootingFormats")).length,
    rulesets: (await getAllRecords("rulesets")).length,
    rules: (await getAllRecords("scoringRules")).length,
  };
  await ensureTrainingReferenceDataSeeded();
  assert.deepEqual({
    formats: (await getAllRecords("shootingFormats")).length,
    rulesets: (await getAllRecords("rulesets")).length,
    rules: (await getAllRecords("scoringRules")).length,
  }, before);
});

test("V1 Two-shoot : deux voies configurées constituent deux composants de comptabilisation", async () => {
  await resetDatabase();
  await seed();
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    const target = snapshot.targets[0];
    target.positions = [
      { id: "position-a", activityTargetId: "target-1", order: 1, code: "A", createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "position-b", activityTargetId: "target-1", order: 2, code: "B", createdAt: "2026-01-01T00:00:00.000Z" },
    ];
    target.componentPositions = [
      { id: "component-position-a", targetComponentId: "component-1", targetPositionId: "position-a", order: 1, createdAt: "2026-01-01T00:00:00.000Z" },
      { id: "component-position-b", targetComponentId: "component-1", targetPositionId: "position-b", order: 2, createdAt: "2026-01-01T00:00:00.000Z" },
    ];
    const format = snapshot.rulesetSnapshot!.configuration.shootingFormats![0];
    format.arrowsPerShootingUnit = 2;
    format.arrowsMode = "fixed";
    format.stopAfterScoringHit = false;
    format.scoreAggregation = "sum";
    format.additionalRules = {
      maxComponents: 2,
      maxShootingUnits: 2,
      maxTotalArrows: 2,
      shootingUnitArrowDistribution: { singleUnit: 2, multipleUnits: 1 },
    };
    await requestToPromise(store.put(snapshot));
  });

  await saveShotRecord({
    id: "two-shoot-position-a", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-1", targetPositionId: "position-a",
    result: "hit", hitZoneId: "zone-1",
  });
  await saveShotRecord({
    id: "two-shoot-position-b", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-1", targetPositionId: "position-b",
    result: "hit", hitZoneId: "zone-1",
  });
  await assert.rejects(saveShotRecord({
    id: "two-shoot-extra-arrow-position-a", scoreSheetId: sheet.id, shotNumber: 2,
    targetId: "target-1", targetComponentId: "component-1", targetPositionId: "position-a",
    result: "hit", hitZoneId: "zone-1",
  }), /maximum 1 flèche/);
  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    snapshot.targets[0].positions.push({ id: "position-c", activityTargetId: "target-1", order: 3, code: "C", createdAt: "2026-01-01T00:00:00.000Z" });
    snapshot.targets[0].componentPositions.push({ id: "component-position-c", targetComponentId: "component-1", targetPositionId: "position-c", order: 3, createdAt: "2026-01-01T00:00:00.000Z" });
    await requestToPromise(store.put(snapshot));
  });
  await assert.rejects(saveShotRecord({
    id: "two-shoot-third-position", scoreSheetId: sheet.id, shotNumber: 1,
    targetId: "target-1", targetComponentId: "component-1", targetPositionId: "position-c",
    result: "hit", hitZoneId: "zone-1",
  }), /maximum 2 composant\(s\) de comptabilisation/);
});

test("V1 : le seed met à niveau les anciennes références Two-shoot sans écraser les autres personnalisations", async () => {
  await resetDatabase();
  await ensureTrainingReferenceDataSeeded();
  await withAppTransaction(["shootingFormats", "rulesets"], "readwrite", async (tx) => {
    const formatStore = tx.objectStore("shootingFormats");
    const format = await requestToPromise(formatStore.get("seed-format-two-shoot")) as import("@/lib/models").ShootingFormat;
    await requestToPromise(formatStore.put({
      ...format,
      code: "TWO_SHOOT",
      name: "Two-shoot",
      additionalRules: { maxComponents: 2, customUserNote: "Conserver cette note" },
    }));
    const rulesetStore = tx.objectStore("rulesets");
    const ruleset = await requestToPromise(rulesetStore.get("seed-ruleset-two-shoot")) as import("@/lib/models").Ruleset;
    await requestToPromise(rulesetStore.put({ ...ruleset, name: "Two-shoot" }));
  });

  await ensureTrainingReferenceDataSeeded();
  const format = (await getAllRecords("shootingFormats")).find((item) => item.id === "seed-format-two-shoot");
  const ruleset = (await getAllRecords("rulesets")).find((item) => item.id === "seed-ruleset-two-shoot");
  assert.equal(format?.code, "TWO_SHOOT_FFTL");
  assert.equal(format?.name, "Two-shoot FFTL");
  assert.equal(format?.additionalRules?.maxShootingUnits, 2);
  assert.equal(format?.additionalRules?.maxTotalArrows, 2);
  assert.deepEqual(format?.additionalRules?.shootingUnitArrowDistribution, { singleUnit: 2, multipleUnits: 1 });
  assert.equal(format?.additionalRules?.customUserNote, "Conserver cette note");
  assert.equal(ruleset?.name, "Two-shoot FFTL");
});


test("V1 : une cible composée crée une voie de score par composant sans position de tir", () => {
  const target = {
    target: {
      id: "target-composite",
      activityId: "activity-1",
      courseId: "course-1",
      number: "1",
      name: "Lynx grimpant",
      kind: "composite",
      compositeType: "other",
      createdAt: "2026-01-01T00:00:00.000Z",
    },
    components: [
      { component: { id: "component-a", activityTargetId: "target-composite", order: 1, targetTypeId: "type-1", name: "Composant 1", createdAt: "2026-01-01T00:00:00.000Z" } },
      { component: { id: "component-b", activityTargetId: "target-composite", order: 2, targetTypeId: "type-1", name: "Composant 2", createdAt: "2026-01-01T00:00:00.000Z" } },
    ],
    positions: [],
    componentPositions: [],
    shootingConfigurations: [],
  } as import("@/lib/models").ActivityTargetSnapshot;

  const lanes = buildTrainingScoringLanes(target);
  assert.equal(lanes.length, 2);
  assert.deepEqual(lanes.map((lane) => lane.componentId), ["component-a", "component-b"]);
  assert.deepEqual(lanes.map((lane) => lane.positionId), [undefined, undefined]);
});

test("V1 entraînement : la catégorie est facultative et le score n'est calculé que si le barème est commun", async () => {
  await resetDatabase();
  const { courseSnapshot } = await seed();
  const ruleset = courseSnapshot.rulesetSnapshot!;
  const secondCategory = { id: "category-2", code: "C2", name: "Deuxième catégorie" };
  const sharedSnapshot: ActivityCourseSnapshot = {
    ...courseSnapshot,
    rulesetSnapshot: {
      ...ruleset,
      configuration: {
        ...ruleset.configuration,
        categories: [...(ruleset.configuration.categories ?? []), secondCategory],
        scoringRules: [
          ...ruleset.configuration.scoringRules,
          { id: "rule-max-2", categoryId: "category-2", targetTypeId: "type-1", targetZoneId: "zone-1", result: "hit", points: 10 },
          { id: "rule-injured-2", categoryId: "category-2", targetTypeId: "type-1", targetZoneId: "zone-injured", result: "hit", points: 5 },
        ],
      },
    },
  };
  const shot: ShotRecord = {
    id: "category-free-shot", scoreSheetId: "category-free-sheet", targetId: "target-1",
    targetComponentId: "component-1", shotNumber: 1, result: "hit", hitZoneId: "zone-1",
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  assert.equal(calculateTrainingScoreSummary(sharedSnapshot, "format-1", undefined, [shot]).scoreTotal, 10);

  const divergentSnapshot: ActivityCourseSnapshot = {
    ...sharedSnapshot,
    rulesetSnapshot: {
      ...sharedSnapshot.rulesetSnapshot!,
      configuration: {
        ...sharedSnapshot.rulesetSnapshot!.configuration,
        scoringRules: sharedSnapshot.rulesetSnapshot!.configuration.scoringRules.map((rule) =>
          rule.id === "rule-max-2" ? { ...rule, points: 12 } : rule
        ),
      },
    },
  };
  assert.throws(
    () => calculateTrainingScoreSummary(divergentSnapshot, "format-1", undefined, [shot]),
    /Le score dépend de la catégorie/,
  );

  await withAppTransaction(["activities", "activityCourseSnapshots", "activityRulesetSnapshots"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
    const currentSnapshot = await requestToPromise(tx.objectStore("activityCourseSnapshots").get("course-snapshot-1")) as ActivityCourseSnapshot;
    await requestToPromise(tx.objectStore("activityCourseSnapshots").put({
      ...currentSnapshot,
      course: { ...currentSnapshot.course, scoringCategoryId: undefined },
      rulesetSnapshot: {
        ...ruleset,
        configuration: {
          ...ruleset.configuration,
          categories: [...(ruleset.configuration.categories ?? [])],
          scoringRules: [...ruleset.configuration.scoringRules],
        },
      },
    }));
    const storedRuleset = await requestToPromise(tx.objectStore("activityRulesetSnapshots").get("rules-snapshot-1")) as ActivityRulesetSnapshot;
    await requestToPromise(tx.objectStore("activityRulesetSnapshots").put({
      ...storedRuleset,
      configuration: {
        ...ruleset.configuration,
        categories: [...(ruleset.configuration.categories ?? [])],
        scoringRules: [...ruleset.configuration.scoringRules],
      },
    }));
  });
  const sheets = await createMissingTrainingScoreSheets("activity-1", "course-1");
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].scoringCategoryId, undefined);
});

test("V1 : une cible créée compte même si aucune flèche n'est renseignée", async () => {
  await resetDatabase();
  const { courseSnapshot } = await seed();
  const summary = calculateTrainingScoreSummary(courseSnapshot, "format-1", "category-1", []);
  assert.equal(summary.scoreTotal, 0);
  assert.equal(summary.targetsShot, 1);
  assert.equal(summary.arrowsShot, 0);
});

test("V1 parcours à nombre défini : le nombre de cibles est respecté avant la création des feuilles", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityCourses", "targetTypes"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training" }));
    const course = await requestToPromise(tx.objectStore("activityCourses").get("course-1")) as ActivityCourse;
    await requestToPromise(tx.objectStore("activityCourses").put({ ...course, targetMode: "fixed", targetCount: 1 }));
    await requestToPromise(tx.objectStore("targetTypes").put({
      id: "type-1", code: "T1", name: "Cible", category: "3d", createdAt: activity.createdAt,
    }));
  });

  await withAppTransaction(["activityCourseSnapshots"], "readwrite", async (tx) => {
    const store = tx.objectStore("activityCourseSnapshots");
    const snapshot = await requestToPromise(store.get("course-snapshot-1")) as ActivityCourseSnapshot;
    snapshot.targets = [];
    await requestToPromise(store.put(snapshot));
  });

  await assert.rejects(createMissingTrainingScoreSheets("activity-1", "course-1"), /Renseignez les 1 cibles prévues/);
  await saveActivityTarget({
    id: "target-fixed-1", activityId: "activity-1", courseId: "course-1",
    number: "1", name: "Lynx grimpant", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  const sheets = await createMissingTrainingScoreSheets("activity-1", "course-1");
  assert.equal(sheets.length, 1);
  await assert.rejects(saveActivityTarget({
    id: "target-fixed-2", activityId: "activity-1", courseId: "course-1",
    number: "2", name: "Renard", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  }), /déjà les 1 cibles prévues/);
});


test("V1 parcours : chaque parcours conserve ses propres cibles et sa validation est explicite", async () => {
  await resetDatabase();
  const { activity } = await seed();
  await withAppTransaction(["activityCourses", "targetTypes"], "readwrite", async (tx) => {
    const course = await requestToPromise(tx.objectStore("activityCourses").get("course-1")) as ActivityCourse;
    await requestToPromise(tx.objectStore("activityCourses").put({
      ...course,
      targetMode: "fixed",
      targetCount: 1,
      rulesetId: "ruleset-1",
      shootingFormatId: "format-1",
      scoringCategoryId: "category-1",
    }));
    await requestToPromise(tx.objectStore("targetTypes").put({
      id: "type-1", code: "T1", name: "Cible", category: "3d", createdAt: activity.createdAt,
    }));
  });

  await assert.rejects(
    validateActivityCourseTargets("course-1"),
    /exactement 1 cibles avant validation/,
    "un parcours incomplet ne peut pas être validé",
  );

  const firstTarget: import("@/lib/models").ActivityTarget = {
    id: "course-1-target-1", activityId: activity.id, courseId: "course-1",
    number: "1", name: "Cible du premier parcours", kind: "simple", targetTypeId: "type-1",
    createdAt: activity.createdAt,
  };
  await saveActivityTarget(firstTarget);
  const validated = await validateActivityCourseTargets("course-1");
  assert.ok(validated.targetsValidatedAt, "la validation explicite est datée");

  const secondCourse = await createActivityCourse({
    activityId: activity.id, name: "Deuxième parcours", targetMode: "fixed", targetCount: 1,
  });
  let data = await getActivityCourseData(activity.id);
  assert.deepEqual(
    data.targets.filter((target) => target.courseId === secondCourse.id),
    [],
    "un nouveau parcours démarre sans reprendre les cibles du précédent",
  );
  assert.deepEqual(
    data.targets.filter((target) => target.courseId === "course-1").map((target) => target.id),
    [firstTarget.id],
    "les cibles existantes restent attachées au premier parcours",
  );

  await assert.rejects(
    saveActivityTarget({ ...firstTarget, courseId: secondCourse.id }),
    /ne peut pas être déplacée vers un autre parcours/,
    "une cible ne peut jamais être déplacée d'un parcours vers un autre",
  );
  await saveActivityTarget({
    ...firstTarget, id: "course-2-target-1", courseId: secondCourse.id,
    name: "Cible du deuxième parcours",
  });
  data = await getActivityCourseData(activity.id);
  assert.deepEqual(data.targets.filter((target) => target.courseId === "course-1").map((target) => target.id), [firstTarget.id]);
  assert.deepEqual(data.targets.filter((target) => target.courseId === secondCourse.id).map((target) => target.id), ["course-2-target-1"]);

  const edited = await saveActivityTarget({ ...firstTarget, name: "Cible modifiée" });
  assert.equal(edited.name, "Cible modifiée");
  const persistedCourse = (await getAllRecords("activityCourses")).find((item) => item.id === "course-1")!;
  assert.equal(persistedCourse.targetsValidatedAt, undefined, "modifier une cible invalide la validation du parcours");
});

test("V1 entraînement individuel : quatre parcours produisent quatre fiches indépendantes avec toutes les cibles et les noms de composants", async () => {
  await resetDatabase();
  const { activity, course, participant, courseSnapshot } = await seed();
  const now = activity.createdAt;
  const targetCount = 4;
  const makeTargets = (courseId: string, prefix: string) => Array.from({ length: targetCount }, (_, targetIndex) => {
    const targetId = `${prefix}-target-${targetIndex + 1}`;
    return {
      target: {
        id: targetId, activityId: activity.id, courseId, number: String(targetIndex + 1),
        name: `Cible ${targetIndex + 1}`, kind: "composite" as const, compositeType: "other" as const,
        createdAt: now,
      },
      components: [1, 2].map((componentIndex) => ({
        component: {
          id: `${targetId}-component-${componentIndex}`, activityTargetId: targetId,
          order: componentIndex, targetTypeId: "type-1",
          name: `Cible ${targetIndex + 1} — composant ${componentIndex}`, createdAt: now,
        },
      })),
      positions: [],
      componentPositions: [],
      shootingConfigurations: [],
    };
  });

  const baseTargets = makeTargets(course.id, "course-1");
  const baseRulesetSnapshot = (await getAllRecords("activityRulesetSnapshots")).find((item) => item.id === "rules-snapshot-1")!;
  await withAppTransaction(
    ["activities", "activityCourses", "activityCourseSnapshots", "activityRulesetSnapshots", "activityTargets", "activityTargetComponents"],
    "readwrite",
    async (tx) => {
      await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
      const updatedCourse = { ...course, targetMode: "fixed" as const, targetCount, shootingFormatId: "format-1", scoringCategoryId: "category-1" };
      await requestToPromise(tx.objectStore("activityCourses").put(updatedCourse));
      await requestToPromise(tx.objectStore("activityCourseSnapshots").put({
        ...courseSnapshot, course: updatedCourse, targets: baseTargets,
      }));
      for (const item of baseTargets) {
        await requestToPromise(tx.objectStore("activityTargets").put(item.target));
        for (const component of item.components) {
          await requestToPromise(tx.objectStore("activityTargetComponents").put(component.component));
        }
      }
    },
  );

  const courseIds = [course.id];
  for (let index = 2; index <= 4; index++) {
    const courseId = `course-${index}`;
    const snapshotId = `course-snapshot-${index}`;
    const rulesetSnapshotId = `rules-snapshot-${index}`;
    const newCourse: ActivityCourse = {
      ...course,
      id: courseId,
      name: `Parcours ${index}`,
      order: index,
      targetMode: "fixed",
      targetCount,
      shootingFormatId: "format-1",
      scoringCategoryId: "category-1",
      configurationSnapshotId: snapshotId,
      rulesetSnapshotId,
    };
    const newRulesetSnapshot: ActivityRulesetSnapshot = {
      ...baseRulesetSnapshot,
      id: rulesetSnapshotId,
      courseId,
    };
    const newSnapshot: ActivityCourseSnapshot = {
      ...courseSnapshot,
      id: snapshotId,
      courseId,
      course: newCourse,
      rulesetSnapshot: newRulesetSnapshot,
      targets: makeTargets(courseId, courseId),
    };
    await withAppTransaction(
      ["activityCourses", "activityCourseSnapshots", "activityRulesetSnapshots"],
      "readwrite",
      async (tx) => {
        await requestToPromise(tx.objectStore("activityCourses").add(newCourse));
        await requestToPromise(tx.objectStore("activityRulesetSnapshots").add(newRulesetSnapshot));
        await requestToPromise(tx.objectStore("activityCourseSnapshots").add(newSnapshot));
      },
    );
    courseIds.push(courseId);
  }

  const createdByCourse = await Promise.all(courseIds.map((courseId) => createMissingTrainingScoreSheets(activity.id, courseId)));
  assert.deepEqual(createdByCourse.map((sheets) => sheets.length), [1, 1, 1, 1]);
  const allSheets = (await getAllRecords("scoreSheets")).filter((sheet) => sheet.activityParticipantId === participant.id);
  assert.equal(allSheets.length, 4);
  assert.deepEqual(new Set(allSheets.map((sheet) => sheet.courseId)), new Set(courseIds));

  for (const sheet of allSheets) {
    const snapshot = (await getAllRecords("activityCourseSnapshots")).find((item) => item.id === sheet.courseSnapshotId)!;
    assert.equal(snapshot.targets.length, targetCount, `la fiche du parcours ${sheet.courseId} doit contenir les quatre cibles`);
    for (const target of snapshot.targets) {
      assert.equal(target.components.length, 2);
      assert.ok(target.components.every((item) => item.component.name?.trim()), "chaque composant doit conserver son nom dans l'instantané");
    }
  }
});

test("V1 entraînement individuel Open : seule une fiche vierge suit les nouvelles cibles", async () => {
  await resetDatabase();
  const { activity, course, participant } = await seed();
  await withAppTransaction(["activities", "activityCourses", "activityTargets", "targetTypes", "activityParticipants"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
    await requestToPromise(tx.objectStore("activityCourses").put({
      ...course, targetMode: "open", targetCount: undefined, rulesetId: "ruleset-1",
    }));
    await requestToPromise(tx.objectStore("targetTypes").put({
      id: "type-1", code: "T1", name: "Cible de test", category: "3d", createdAt: activity.createdAt,
    }));
    await requestToPromise(tx.objectStore("activityTargets").put({
      id: "target-1", activityId: activity.id, courseId: course.id, number: "1",
      name: "Cible 1", kind: "simple", targetTypeId: "type-1", createdAt: activity.createdAt,
    }));
    await requestToPromise(tx.objectStore("activityParticipants").add({
      id: "participant-2", activityId: activity.id,
      visitorIdentity: { firstName: "Alex", lastName: "Visiteur" },
      identitySnapshot: { firstName: "Alex", lastName: "Visiteur" },
      status: "present", createdAt: activity.createdAt,
    } satisfies ActivityParticipant));
  });
  const started = await createScoreSheet({
    activityId: activity.id, courseId: course.id, activityParticipantId: participant.id,
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  const blank = await createScoreSheet({
    activityId: activity.id, courseId: course.id, activityParticipantId: "participant-2",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await saveShotRecord({
    id: "individual-open-first-shot", scoreSheetId: started.id, targetId: "target-1",
    targetComponentId: "component-1", shotNumber: 1, result: "miss",
  });
  const frozenSnapshotId = (await getAllRecords("scoreSheets")).find((item) => item.id === started.id)!.courseSnapshotId;
  await saveActivityTarget({
    id: "target-2", activityId: activity.id, courseId: course.id,
    number: "2", name: "Cible 2", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  const saved = await getAllRecords("scoreSheets");
  const startedAfter = saved.find((item) => item.id === started.id)!;
  const blankAfter = saved.find((item) => item.id === blank.id)!;
  const currentCourse = (await getAllRecords("activityCourses")).find((item) => item.id === course.id)!;
  assert.equal(startedAfter.courseSnapshotId, frozenSnapshotId, "une fiche déjà commencée conserve son instantané");
  assert.equal(blankAfter.courseSnapshotId, currentCourse.configurationSnapshotId, "une fiche vierge suit le dernier instantané");
  const latest = (await getAllRecords("activityCourseSnapshots")).find((item) => item.id === blankAfter.courseSnapshotId)!;
  assert.equal(latest.targets.length, 2);
});

test("V1 entraînement individuel à nombre fixe : une fiche vierge suit les cibles ajoutées puis fige son parcours dès le premier tir", async () => {
  await resetDatabase();
  const { activity, course, participant } = await seed();
  await withAppTransaction(["activities", "activityCourses", "activityTargets", "targetTypes"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
    await requestToPromise(tx.objectStore("activityCourses").put({
      ...course, targetMode: "fixed", targetCount: 4, rulesetId: "ruleset-1",
      shootingFormatId: "format-1", scoringCategoryId: "category-1",
    }));
    await requestToPromise(tx.objectStore("targetTypes").put({
      id: "type-1", code: "T1", name: "Cible de test", category: "3d", createdAt: activity.createdAt,
    }));
    // Le parcours de départ contient déjà sa première cible : elle doit exister
    // dans le magasin métier, pas uniquement dans son ancien instantané de test.
    await requestToPromise(tx.objectStore("activityTargets").put({
      id: "target-1", activityId: activity.id, courseId: course.id, number: "1",
      name: "Cible 1", kind: "simple", targetTypeId: "type-1", createdAt: activity.createdAt,
    }));
  });
  const sheet = await createScoreSheet({
    activityId: activity.id, courseId: course.id, activityParticipantId: participant.id,
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });

  for (let number = 2; number <= 4; number++) {
    await saveActivityTarget({
      id: `individual-target-${number}`, activityId: activity.id, courseId: course.id,
      number: String(number), name: `Cible ${number}`, kind: "simple", targetTypeId: "type-1",
      createdAt: new Date().toISOString(),
    });
  }

  let savedSheet = (await getAllRecords("scoreSheets")).find((item) => item.id === sheet.id)!;
  const currentCourse = (await getAllRecords("activityCourses")).find((item) => item.id === course.id)!;
  assert.equal(savedSheet.courseSnapshotId, currentCourse.configurationSnapshotId);
  const snapshot = (await getAllRecords("activityCourseSnapshots")).find((item) => item.id === savedSheet.courseSnapshotId)!;
  assert.equal(snapshot.targets.length, 4, "la fiche vierge doit intégrer les quatre cibles du parcours individuel");

  await saveShotRecord({
    id: "individual-first-shot", scoreSheetId: sheet.id, targetId: "target-1",
    shotNumber: 1, result: "miss",
  });
  const frozenSnapshotId = (await getAllRecords("scoreSheets")).find((item) => item.id === sheet.id)!.courseSnapshotId;
  await saveActivityTarget({
    id: "individual-target-4", activityId: activity.id, courseId: course.id,
    number: "4", name: "Cible 4 renommée", kind: "simple", targetTypeId: "type-1",
    createdAt: new Date().toISOString(),
  });
  savedSheet = (await getAllRecords("scoreSheets")).find((item) => item.id === sheet.id)!;
  assert.equal(savedSheet.courseSnapshotId, frozenSnapshotId, "un parcours déjà commencé conserve son instantané historique");
});


test("V1 parcours individuel : la duplication copie les cibles et composants sans partager leurs identifiants", async () => {
  await resetDatabase();
  const { activity, course } = await seed();
  const target = {
    id: "duplicate-source-target",
    activityId: activity.id,
    courseId: course.id,
    number: "1",
    name: "Cible source",
    kind: "composite" as const,
    compositeType: "other" as const,
    createdAt: activity.createdAt,
  };
  const components = [
    { id: "duplicate-source-component-1", activityTargetId: target.id, order: 1, targetTypeId: "type-1", name: "Composant gauche", createdAt: activity.createdAt },
    { id: "duplicate-source-component-2", activityTargetId: target.id, order: 2, targetTypeId: "type-1", name: "Composant droit", createdAt: activity.createdAt },
  ];
  await withAppTransaction(
    ["activities", "activityTargets", "activityTargetComponents"],
    "readwrite",
    async (tx) => {
      await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
      await requestToPromise(tx.objectStore("activityTargets").put(target));
      for (const component of components) {
        await requestToPromise(tx.objectStore("activityTargetComponents").put(component));
      }
    },
  );

  const copy = await duplicateCourse(course.id, "Parcours indépendant");
  const data = await getActivityCourseData(activity.id);
  const copiedTarget = data.targets.find((item) => item.courseId === copy.id);
  assert.ok(copiedTarget);
  assert.notEqual(copiedTarget.id, target.id);
  assert.equal(copiedTarget.number, target.number);
  assert.equal(copiedTarget.name, target.name);

  const copiedComponents = data.components
    .filter((item) => item.activityTargetId === copiedTarget.id)
    .sort((a, b) => a.order - b.order);
  assert.equal(copiedComponents.length, 2);
  assert.ok(copiedComponents.every((item, index) => item.id !== components[index].id));
  assert.deepEqual(copiedComponents.map((item) => item.name), ["Composant gauche", "Composant droit"]);

  await saveActivityTarget({ ...target, name: "Cible source modifiée" });
  const refreshed = await getActivityCourseData(activity.id);
  assert.equal(refreshed.targets.find((item) => item.id === target.id)?.name, "Cible source modifiée");
  assert.equal(refreshed.targets.find((item) => item.id === copiedTarget.id)?.name, "Cible source");
});


test("V1 Mes Activités : sauvegarde volontaire et copie indépendante d'une feuille validée", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training", title: "Entraînement du mercredi" }));
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    const { visitorIdentity: _visitorIdentity, competitionRegistrationSnapshot: _registration, ...rest } = participant;
    await requestToPromise(tx.objectStore("activityParticipants").put({ ...rest, archerProfileId: "archer-profile-1", identitySnapshot: { firstName: "Zoé", lastName: "Archer" } }));
  });
  const sheet = await createScoreSheet({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" });
  await withAppTransaction(["scoreSheets"], "readwrite", async (tx) => {
    const source = await requestToPromise(tx.objectStore("scoreSheets").get(sheet.id)) as ScoreSheet;
    await requestToPromise(tx.objectStore("scoreSheets").put({ ...source, status: "completed", scoreTotal: 10, spotCount: 1, targetsShot: 1, arrowsShot: 1 }));
  });
  assert.equal(await getPersonalActivityRecordBySourceSheet(sheet.id), undefined, "une feuille validée n'est pas ajoutée automatiquement");
  const availableSheets = await listValidatedTrainingScoreSheetsForArcher("archer-profile-1");
  assert.equal(availableSheets.length, 1, "la feuille validée est disponible dans le compte de l'archer");
  assert.equal(availableSheets[0].activityTitle, "Entraînement du mercredi");
  assert.equal(availableSheets[0].courseName, "Parcours");
  assert.equal((await listValidatedTrainingScoreSheetsForArcher("another-archer")).length, 0, "un autre archer ne voit pas cette feuille");
  const saved = await saveTrainingScoreSheetToPersonalActivities(sheet.id);
  assert.equal(saved.archerProfileId, "archer-profile-1");
  assert.equal(saved.scoreTotal, 10);
  assert.notEqual(saved.scoreSheetSnapshot.id, sheet.id);
  assert.equal(saved.courseSnapshot.course.name, "Parcours");
  assert.equal(saved.rulesetSnapshot.rulesetName, "Test");
  assert.equal((await listPersonalActivityRecords("archer-profile-1")).length, 1);
  assert.equal((await getPersonalActivityRecordById("archer-profile-1", saved.id))?.id, saved.id);
  assert.equal(await getPersonalActivityRecordById("another-archer", saved.id), undefined, "une autre fiche archer ne peut pas lire cette copie");
  assert.equal((await saveTrainingScoreSheetToPersonalActivities(sheet.id)).id, saved.id, "une seconde demande ne crée pas de doublon");
  await withAppTransaction(["activities", "scoreSheets", "activityCourseSnapshots"], "readwrite", async (tx) => {
    const source = await requestToPromise(tx.objectStore("scoreSheets").get(sheet.id)) as ScoreSheet;
    await requestToPromise(tx.objectStore("scoreSheets").put({ ...source, scoreTotal: 99 }));
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, title: "Titre modifié" }));
    const snapshot = await requestToPromise(tx.objectStore("activityCourseSnapshots").get("course-snapshot-1")) as ActivityCourseSnapshot;
    await requestToPromise(tx.objectStore("activityCourseSnapshots").put({ ...snapshot, course: { ...snapshot.course, name: "Parcours modifié" } }));
  });
  const personal = (await listPersonalActivityRecords("archer-profile-1"))[0];
  assert.equal(personal.scoreTotal, 10);
  assert.equal(personal.activityTitle, "Entraînement du mercredi");
  assert.equal(personal.courseSnapshot.course.name, "Parcours");
  await assert.rejects(deletePersonalActivityRecord("another-archer", saved.id), /n'appartient pas/);
  await deletePersonalActivityRecord("archer-profile-1", saved.id);
  assert.equal((await listPersonalActivityRecords("archer-profile-1")).length, 0);
  assert.ok((await getAllRecords("scoreSheets")).some((item) => item.id === sheet.id), "la suppression de la copie ne supprime pas la feuille source");
});

test("V1 Mes Activités : refuse une feuille dont le participant appartient à un autre archer", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    await requestToPromise(tx.objectStore("activityParticipants").put({
      ...participant, archerProfileId: "archer-profile-1",
      identitySnapshot: { firstName: "Alex", lastName: "Archer" },
      visitorIdentity: undefined,
    }));
  });
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await withAppTransaction(["scoreSheets"], "readwrite", async (tx) => {
    const source = await requestToPromise(tx.objectStore("scoreSheets").get(sheet.id)) as ScoreSheet;
    await requestToPromise(tx.objectStore("scoreSheets").put({ ...source, status: "completed" }));
  });
  const personalCopy = await saveTrainingScoreSheetToPersonalActivities(sheet.id);
  assert.equal(personalCopy.archerProfileId, "archer-profile-1");
  await withAppTransaction(["activityParticipants"], "readwrite", async (tx) => {
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    await requestToPromise(tx.objectStore("activityParticipants").put({ ...participant, archerProfileId: "another-archer" }));
  });
  await assert.rejects(
    saveTrainingScoreSheetToPersonalActivities(sheet.id),
    /ne correspond pas au profil de l'archer/,
    "une nouvelle demande ne doit pas révéler une copie existante après rupture du rattachement propriétaire",
  );
  assert.equal((await getAllRecords("personalActivityRecords")).length, 1, "la copie existante reste intacte");
});

test("V1 feuilles d'entraînement : l'archer peut supprimer sa feuille, ses tirs et sa copie personnelle", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    const { visitorIdentity: _visitorIdentity, competitionRegistrationSnapshot: _registration, ...rest } = participant;
    await requestToPromise(tx.objectStore("activityParticipants").put({ ...rest, archerProfileId: "archer-profile-1", identitySnapshot: { firstName: "Zoé", lastName: "Archer" } }));
  });
  const sheet = await createScoreSheet({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" });
  await saveShotRecord({ id: "owned-sheet-shot", scoreSheetId: sheet.id, targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss" });
  await setScoreSheetEntryStatus(sheet.id, "completed");
  const personal = await saveTrainingScoreSheetToPersonalActivities(sheet.id);
  await assert.rejects(deleteTrainingScoreSheetForArcher("another-archer", sheet.id), /n'appartient pas/);
  assert.ok((await getAllRecords("scoreSheets")).some((item) => item.id === sheet.id), "un autre archer ne peut pas supprimer la feuille");
  await deleteTrainingScoreSheetForArcher("archer-profile-1", sheet.id);
  assert.ok(!(await getAllRecords("scoreSheets")).some((item) => item.id === sheet.id), "la feuille source est supprimée");
  assert.ok(!(await getAllRecords("shotRecords")).some((item) => item.id === "owned-sheet-shot"), "les tirs liés sont supprimés");
  assert.ok(!(await getAllRecords("personalActivityRecords")).some((item) => item.id === personal.id), "la copie personnelle est supprimée avec la feuille");
});

test("V1 entraînement collectif : supprimer une feuille ne touche pas aux autres archers ni au parcours partagé", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training" }));
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    const { visitorIdentity: _visitorIdentity, competitionRegistrationSnapshot: _registration, ...rest } = participant;
    await requestToPromise(tx.objectStore("activityParticipants").put({ ...rest, archerProfileId: "archer-profile-1", identitySnapshot: { firstName: "Zoé", lastName: "Archer" } }));
    await requestToPromise(tx.objectStore("activityParticipants").add({
      ...rest,
      id: "participant-2",
      archerProfileId: "archer-profile-2",
      identitySnapshot: { firstName: "Alex", lastName: "Archer" },
    }));
  });

  const firstSheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  const secondSheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-2",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });

  await saveShotRecord({ id: "collective-shot-1", scoreSheetId: firstSheet.id, targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss" });
  await saveShotRecord({ id: "collective-shot-2", scoreSheetId: secondSheet.id, targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss" });
  await setScoreSheetEntryStatus(firstSheet.id, "completed");
  await setScoreSheetEntryStatus(secondSheet.id, "completed");
  const firstCopy = await saveTrainingScoreSheetToPersonalActivities(firstSheet.id);
  const secondCopy = await saveTrainingScoreSheetToPersonalActivities(secondSheet.id);

  await deleteTrainingScoreSheetForArcher("archer-profile-1", firstSheet.id);

  const remainingSheets = await getAllRecords("scoreSheets") as ScoreSheet[];
  const remainingShots = await getAllRecords("shotRecords") as ShotRecord[];
  const remainingCopies = await getAllRecords("personalActivityRecords") as PersonalActivityRecord[];
  const remainingParticipants = await getAllRecords("activityParticipants") as ActivityParticipant[];
  const remainingActivities = await getAllRecords("activities") as Activity[];

  assert.ok(!remainingSheets.some((item) => item.id === firstSheet.id), "la feuille de l'archer demandeur est supprimée");
  assert.ok(remainingSheets.some((item) => item.id === secondSheet.id), "la feuille du second archer est conservée");
  assert.ok(!remainingShots.some((item) => item.id === "collective-shot-1"), "les tirs de la feuille supprimée sont effacés");
  assert.ok(remainingShots.some((item) => item.id === "collective-shot-2"), "les tirs de l'autre feuille sont conservés");
  assert.ok(!remainingCopies.some((item) => item.id === firstCopy.id), "la copie personnelle du demandeur est effacée");
  assert.ok(remainingCopies.some((item) => item.id === secondCopy.id), "la copie personnelle de l'autre archer est conservée");
  assert.ok(remainingParticipants.some((item) => item.id === "participant-1"), "le participant reste dans la séance");
  assert.ok(remainingParticipants.some((item) => item.id === "participant-2"), "l'autre participant reste dans la séance");
  assert.ok(remainingActivities.some((item) => item.id === "activity-1"), "l'activité collective reste intacte");
});

test("V1 entraînement individuel : l'archer peut supprimer toute sa séance et les données associées", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "individual_training" }));
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    const { visitorIdentity: _visitorIdentity, competitionRegistrationSnapshot: _registration, ...rest } = participant;
    await requestToPromise(tx.objectStore("activityParticipants").put({
      ...rest, archerProfileId: "archer-profile-1", identitySnapshot: { firstName: "Zoé", lastName: "Archer" },
    }));
  });
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await saveShotRecord({ id: "individual-session-shot", scoreSheetId: sheet.id, targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss" });
  await setScoreSheetEntryStatus(sheet.id, "completed");
  const personal = await saveTrainingScoreSheetToPersonalActivities(sheet.id);
  assert.equal((await listTrainingActivitiesForArcher("archer-profile-1")).length, 1);
  const result = await deleteTrainingActivityForArcher("archer-profile-1", "activity-1");
  assert.equal(result.deletedWholeActivity, true);
  assert.equal((await getAllRecords("activities")).some((item) => item.id === "activity-1"), false);
  assert.equal((await getAllRecords("activityCourses")).some((item) => item.id === "course-1"), false);
  assert.equal((await getAllRecords("scoreSheets")).some((item) => item.id === sheet.id), false);
  assert.equal((await getAllRecords("shotRecords")).some((item) => item.id === "individual-session-shot"), false);
  assert.equal((await getAllRecords("personalActivityRecords")).some((item) => item.id === personal.id), false);
});


test("V1 Activités : le gestionnaire peut supprimer une séance complète et toutes ses données", async () => {
  await resetDatabase();
  const { activity, course, participant } = await seed();
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training" }));
    await requestToPromise(tx.objectStore("activityParticipants").put({
      ...participant, archerProfileId: "archer-profile-1", identitySnapshot: { firstName: "Zoé", lastName: "Archer" },
    }));
  });
  const sheet = await createScoreSheet({
    activityId: activity.id, courseId: course.id, activityParticipantId: participant.id,
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await saveShotRecord({ id: "manager-delete-shot", scoreSheetId: sheet.id, targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss" });
  await setScoreSheetEntryStatus(sheet.id, "completed");
  const personal = await saveTrainingScoreSheetToPersonalActivities(sheet.id);
  await deleteTrainingActivity(activity.id);
  for (const [store, id] of [
    ["activities", activity.id],
    ["activityParticipants", participant.id],
    ["activityCourses", course.id],
    ["scoreSheets", sheet.id],
    ["shotRecords", "manager-delete-shot"],
    ["personalActivityRecords", personal.id],
  ] as const) {
    assert.equal((await getAllRecords(store)).some((record) => record.id === id), false, `${store} record should be deleted`);
  }
  await assert.rejects(deleteTrainingActivity(activity.id), /introuvable ou ne peut pas être supprimée/);
});

test("V1 entraînement collectif : supprimer sa séance depuis son compte ne touche qu'à sa participation", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activities", "activityParticipants"], "readwrite", async (tx) => {
    const activity = await requestToPromise(tx.objectStore("activities").get("activity-1")) as Activity;
    await requestToPromise(tx.objectStore("activities").put({ ...activity, type: "collective_training" }));
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    const { visitorIdentity: _visitorIdentity, competitionRegistrationSnapshot: _registration, ...rest } = participant;
    await requestToPromise(tx.objectStore("activityParticipants").put({
      ...rest, archerProfileId: "archer-profile-1", identitySnapshot: { firstName: "Zoé", lastName: "Archer" },
    }));
    await requestToPromise(tx.objectStore("activityParticipants").add({
      ...rest, id: "participant-2", archerProfileId: "archer-profile-2",
      identitySnapshot: { firstName: "Alex", lastName: "Archer" },
    }));
  });
  const firstSheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  const secondSheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-2",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await saveShotRecord({ id: "collective-session-shot-1", scoreSheetId: firstSheet.id, targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss" });
  await saveShotRecord({ id: "collective-session-shot-2", scoreSheetId: secondSheet.id, targetId: "target-1", targetComponentId: "component-1", shotNumber: 1, result: "miss" });
  await setScoreSheetEntryStatus(firstSheet.id, "completed");
  await setScoreSheetEntryStatus(secondSheet.id, "completed");
  const firstCopy = await saveTrainingScoreSheetToPersonalActivities(firstSheet.id);
  const secondCopy = await saveTrainingScoreSheetToPersonalActivities(secondSheet.id);
  const result = await deleteTrainingActivityForArcher("archer-profile-1", "activity-1");
  assert.equal(result.deletedWholeActivity, false);
  assert.ok((await getAllRecords("activities")).some((item) => item.id === "activity-1"));
  assert.ok((await getAllRecords("activityCourses")).some((item) => item.id === "course-1"));
  assert.ok(!(await getAllRecords("activityParticipants")).some((item) => item.id === "participant-1"));
  assert.ok((await getAllRecords("activityParticipants")).some((item) => item.id === "participant-2"));
  assert.ok(!(await getAllRecords("scoreSheets")).some((item) => item.id === firstSheet.id));
  assert.ok((await getAllRecords("scoreSheets")).some((item) => item.id === secondSheet.id));
  assert.ok(!(await getAllRecords("shotRecords")).some((item) => item.id === "collective-session-shot-1"));
  assert.ok((await getAllRecords("shotRecords")).some((item) => item.id === "collective-session-shot-2"));
  assert.ok(!(await getAllRecords("personalActivityRecords")).some((item) => item.id === firstCopy.id));
  assert.ok((await getAllRecords("personalActivityRecords")).some((item) => item.id === secondCopy.id));
});

test("V1 compétition : l'archer peut retirer son résultat et ses feuilles de son compte sans toucher aux originaux organisateur", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activityParticipants"], "readwrite", async (tx) => {
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    const { visitorIdentity: _visitorIdentity, ...rest } = participant;
    await requestToPromise(tx.objectStore("activityParticipants").put({
      ...rest, archerProfileId: "archer-profile-1", identitySnapshot: { firstName: "Zoé", lastName: "Archer" },
    }));
  });
  const sheet = await createScoreSheet({
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
  });
  await saveShotRecord({
    id: "organizer-owned-competition-shot", scoreSheetId: sheet.id, targetId: "target-1",
    targetComponentId: "component-1", shotNumber: 1, result: "miss",
  });
  const official: OfficialScore = {
    id: "official-competition-result-1", participantCourseKey: "participant-1:course-1",
    activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1",
    archerProfileId: "archer-profile-1", archerIdentity: { firstName: "Zoé", lastName: "Archer" },
    courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1",
    shootingFormatId: "format-1", scoringCategoryId: "category-1",
    sourceScoreSheetIds: [sheet.id], sportingScore: 0, officialScore: 0, spotCount: 0,
    status: "validated", firstReceivedAt: "2026-01-01T10:00:00.000Z",
    receivedByPersonId: "organizer-1", validatedAt: "2026-01-01T11:00:00.000Z",
    validatedByPersonId: "organizer-1", createdAt: "2026-01-01T10:00:00.000Z",
  };
  await withAppTransaction(["officialScores"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("officialScores").add(official));
  });
  assert.equal((await listCompetitionResultsForArcher("archer-profile-1"))[0].sourceSheets.length, 1);
  await assert.rejects(deleteCompetitionResultForArcher("another-archer", official.id), /n'appartient pas/);
  await assert.rejects(deleteCompetitionScoreSheetForArcher("another-archer", sheet.id), /n'appartient pas/);
  await deleteCompetitionScoreSheetForArcher("archer-profile-1", sheet.id);
  const remainingResult = await listCompetitionResultsForArcher("archer-profile-1");
  assert.equal(remainingResult.length, 1, "retirer une feuille ne supprime pas le résultat du compte");
  assert.equal(remainingResult[0].sourceSheets.length, 0, "la feuille est masquée uniquement dans le compte de l'archer");
  await deleteCompetitionResultForArcher("archer-profile-1", official.id);
  assert.equal((await listCompetitionResultsForArcher("archer-profile-1")).length, 0);
  assert.deepEqual(await getAllRecords("officialScores"), [official], "le résultat officiel reste chez l'organisateur");
  assert.ok((await getAllRecords("scoreSheets")).some((item) => item.id === sheet.id), "la feuille originale reste chez l'organisateur");
  assert.ok((await getAllRecords("shotRecords")).some((item) => item.id === "organizer-owned-competition-shot"), "les tirs originaux restent chez l'organisateur");
  const removals = await getAllRecords("archerCompetitionRecordRemovals");
  assert.equal(removals.length, 1);
  assert.deepEqual(removals[0].sourceScoreSheetIds, [sheet.id]);
  assert.deepEqual(removals[0].removedSourceScoreSheetIds, [sheet.id]);
  assert.ok(removals[0].resultRemovedAt);
});

test("V1 feuilles de compétition : la suppression par l'archer est refusée", async () => {
  await resetDatabase();
  await seed();
  await withAppTransaction(["activityParticipants"], "readwrite", async (tx) => {
    const participant = await requestToPromise(tx.objectStore("activityParticipants").get("participant-1")) as ActivityParticipant;
    await requestToPromise(tx.objectStore("activityParticipants").put({ ...participant, archerProfileId: "archer-profile-1" }));
  });
  const sheet = await createScoreSheet({ activityId: "activity-1", courseId: "course-1", activityParticipantId: "participant-1", courseSnapshotId: "course-snapshot-1", rulesetSnapshotId: "rules-snapshot-1", shootingFormatId: "format-1", scoringCategoryId: "category-1" });
  await assert.rejects(deleteTrainingScoreSheetForArcher("archer-profile-1", sheet.id), /réservée à ses feuilles d'entraînement/);
  assert.ok((await getAllRecords("scoreSheets")).some((item) => item.id === sheet.id));
});


test("V1 règlement amical : un format FFTA peut être enregistré sans transformer le règlement en fédéral", async () => {
  await resetDatabase();
  const { course } = await seed();
  await ensureTrainingReferenceDataSeeded();

  const snapshot = await associateRulesetWithCourse(
    course.id,
    "seed-ruleset-two-shoot-ffta",
    undefined,
    "seed-format-two-shoot-ffta",
    "friendly",
  );
  const data = await getActivityCourseData(course.activityId);
  const savedCourse = data.courses.find((item) => item.id === course.id);

  assert.equal(savedCourse?.regulationType, "friendly");
  assert.equal(savedCourse?.shootingFormatId, "seed-format-two-shoot-ffta");
  assert.equal(snapshot.regulationType, "friendly");
  assert.ok(snapshot.configuration.shootingFormats?.some((format) => format.id === "seed-format-two-shoot-ffta"));
});

test("V1 Lot 5 : insertion d'une cible à un rang et renumérotation après suppression", async () => {
  await resetDatabase();
  const { activity, course } = await seed();
  await withAppTransaction(["targetTypes", "activityCourses"], "readwrite", async (tx) => {
    await requestToPromise(tx.objectStore("targetTypes").put({
      id: "type-1", code: "T1", name: "Cible", category: "3d", createdAt: activity.createdAt,
    }));
    const current = await requestToPromise(tx.objectStore("activityCourses").get(course.id)) as ActivityCourse;
    await requestToPromise(tx.objectStore("activityCourses").put({ ...current, targetMode: "open", targetCount: undefined }));
  });
  const base = {
    activityId: activity.id, courseId: course.id, kind: "simple" as const,
    targetTypeId: "type-1", createdAt: activity.createdAt,
  };
  await saveActivityTarget({ ...base, id: "lot5-target-1", number: "1", name: "Première", category: "Groupe II", distanceYards: 30 });
  await saveActivityTarget({ ...base, id: "lot5-target-2", number: "2", name: "Deuxième" });
  await saveActivityTarget({ ...base, id: "lot5-target-inserted", number: "2", name: "Insérée" }, 2);

  let targets = (await getAllRecords("activityTargets")).filter((item) => item.courseId === course.id);
  assert.deepEqual(targets.sort((a, b) => Number(a.number) - Number(b.number)).map((item) => [item.id, item.number]), [
    ["lot5-target-1", "1"],
    ["lot5-target-inserted", "2"],
    ["lot5-target-2", "3"],
  ]);
  const enrichedTarget = targets.find((item) => item.id === "lot5-target-1");
  assert.equal(enrichedTarget?.category, "Groupe II");
  assert.equal(enrichedTarget?.distanceYards, 30);

  await deleteActivityTarget("lot5-target-inserted");
  targets = (await getAllRecords("activityTargets")).filter((item) => item.courseId === course.id);
  assert.deepEqual(targets.sort((a, b) => Number(a.number) - Number(b.number)).map((item) => [item.id, item.number]), [
    ["lot5-target-1", "1"],
    ["lot5-target-2", "2"],
  ]);
});
