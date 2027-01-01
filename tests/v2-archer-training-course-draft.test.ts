import assert from "node:assert/strict";
import test from "node:test";
import { buildActivityCourseSnapshot, type TrainingCourseTargetDraft } from "../lib/v2/shared/activity-course-draft";
import { buildTrainingCourseSnapshot, getTrainingPresetScoringZones } from "../lib/v2/archer/training-course-draft";

const base = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  sessionDate: "2026-12-27",
  courseId: "22222222-2222-4222-8222-222222222222",
  courseName: "Parcours du matin",
  courseDescription: "Parcours de test avec cibles variées.",
  courseOrder: 1,
  targetMode: "fixed" as const,
  targetCount: 1,
  targets: [{ name: "Cible 1", kind: "simple" as const, positionCodes: ["A"], arrowsAllowed: "", stopAfterScoringHit: "", scoreAggregation: "", components: [] }] satisfies TrainingCourseTargetDraft[],
};

test("builds a shared activity course snapshot independently of the Archer training adapter", () => {
  const snapshot = buildActivityCourseSnapshot({
    activityId: "33333333-3333-4333-8333-333333333333",
    activityDate: "2026-12-27",
    courseId: base.courseId,
    courseName: "Parcours de compétition",
    courseOrder: 1,
    targetMode: "fixed",
    targetCount: 1,
    regulation: "fed-fftl",
    rulePreset: "animal-round",
    targets: base.targets,
  });
  assert.equal(snapshot.activityId, "33333333-3333-4333-8333-333333333333");
  assert.equal(snapshot.course.activityId, snapshot.activityId);
  assert.equal(snapshot.targets[0]?.target.activityId, snapshot.activityId);
});

test("builds an immutable V1-shaped simple target snapshot with explicit FFTL format", () => {
  const snapshot = buildTrainingCourseSnapshot({ ...base, regulation: "fed-fftl", rulePreset: "two-shoot-fftl" });
  assert.equal(snapshot.course.targetCount, 1);
  assert.equal(snapshot.course.description, "Parcours de test avec cibles variées.");
  assert.equal(snapshot.course.shootingFormatId, "seed-format-two-shoot");
  assert.equal(snapshot.rulesetSnapshot?.configuration.shootingFormats?.[0]?.scoreAggregation, "sum");
  assert.equal(snapshot.rulesetSnapshot?.configuration.scoringRules.find((rule) => rule.targetZoneId === "seed-zone-two-kill")?.points, 8);
  assert.equal(snapshot.targets[0]?.target.kind, "simple");
  assert.equal(snapshot.targets[0]?.targetType?.id, "seed-target-type-3d");
  assert.equal(snapshot.targets[0]?.target.targetConfigurationId, "seed-target-configuration-3d-generic");
  assert.deepEqual(snapshot.targets[0]?.shootingConfigurations[0]?.configuration.additionalRules, undefined);
  assert.deepEqual(snapshot.rulesetSnapshot?.configuration.shootingFormats?.[0]?.additionalRules?.componentArrowDistribution, { oneComponent: "two_arrows_on_component", twoComponents: "one_arrow_per_component" });
});

test("builds composite targets with separately identified physical components", () => {
  const snapshot = buildTrainingCourseSnapshot({
    ...base,
    regulation: "fed-fftl", rulePreset: "animal-round",
    targets: [{ name: "Cible composée", kind: "composite", positionCodes: ["A", "B"], arrowsAllowed: "", stopAfterScoringHit: "", scoreAggregation: "", spotCountingEnabled: true, maxSpotsPerComponent: 2, components: [{ name: "Tête", positionCode: "A", arrowsAllowed: 1 }, { name: "Corps", positionCode: "B", arrowsAllowed: 2 }] }],
  });
  const target = snapshot.targets[0];
  assert.equal(target?.target.kind, "composite");
  assert.equal(target?.target.kind === "composite" ? target.target.compositeType : undefined, "herd");
  assert.deepEqual(target?.components.map((item) => item.component.name), ["Tête", "Corps"]);
  assert.deepEqual(target?.positions.map((position) => position.code), ["A", "B"]);
  assert.deepEqual(target?.componentPositions.map((position) => position.arrowsAllowed), [1, 2]);
  assert.equal(target?.componentPositions[1]?.targetPositionId, target?.positions[1]?.id);
  assert.deepEqual(target?.shootingConfigurations[0]?.configuration.spotCounting, { enabled: true, maxPerComponent: 2 });
  assert.notEqual(target?.components[0]?.component.id, target?.components[1]?.component.id);
  assert.equal(snapshot.rulesetSnapshot?.configuration.shootingFormats?.[0]?.scoreAggregation, "first_hit");
});

test("exposes the frozen scoring zones and arrow-rank values for the editor", () => {
  const animal = getTrainingPresetScoringZones("animal-round");
  assert.deepEqual(animal.map((zone) => [zone.code, zone.points, zone.isSpot]), [["KILL", 20, false], ["WOUND", 18, false], ["MISS", 0, false], ["SPOT", 0, true]]);
  assert.equal(animal.find((zone) => zone.code === "KILL")?.arrowOverrides.find((override) => override.shotNumber === 3)?.points, 12);
  const ffta = getTrainingPresetScoringZones("two-shoot-ffta");
  assert.equal(ffta.find((zone) => zone.code === "WOUND")?.arrowOverrides[0]?.points, 10);
});

test("captures the FFTA arrow-rank scoring overrides in the frozen ruleset", () => {
  const snapshot = buildTrainingCourseSnapshot({ ...base, regulation: "fed-ffta", rulePreset: "two-shoot-ffta" });
  const format = snapshot.rulesetSnapshot?.configuration.shootingFormats?.[0];
  assert.equal(format?.arrowScoringOverrides?.find((item) => item.shotNumber === 2 && item.targetZoneId === "seed-zone-two-kill")?.points, 15);
  assert.equal(snapshot.rulesetSnapshot?.configuration.scoringRules.find((rule) => rule.targetZoneId === "seed-zone-two-kill")?.points, 20);
});

test("enforces the component limits of the selected shooting format", () => {
  const component = (name: string) => ({ name, positionCode: "A", arrowsAllowed: "" as const });
  assert.throws(() => buildTrainingCourseSnapshot({
    ...base,
    regulation: "fed-fftl",
    rulePreset: "animal-round",
    targets: [{
      name: "Animal composé",
      kind: "composite",
      positionCodes: ["A"],
      arrowsAllowed: "",
      stopAfterScoringHit: "",
      scoreAggregation: "",
      components: [component("A"), component("B"), component("C"), component("D")],
    }],
  }), /dépasse la limite de 3 composant/);
  assert.throws(() => buildTrainingCourseSnapshot({
    ...base,
    regulation: "fed-fftl",
    rulePreset: "two-shoot-fftl",
    targets: [{
      name: "Deux tirs",
      kind: "composite",
      positionCodes: ["A"],
      arrowsAllowed: "",
      stopAfterScoringHit: "",
      scoreAggregation: "",
      components: [component("A"), component("B"), component("C")],
    }],
  }), /dépasse la limite de 2 composant/);
});

test("rejects empty targets but accepts composite components without names", () => {
  assert.throws(() => buildTrainingCourseSnapshot({ ...base, regulation: "fed-fftl", rulePreset: "two-shoot-fftl", targets: [] }), /Ajoutez entre 1/);
  const snapshot = buildTrainingCourseSnapshot({
    ...base, regulation: "fed-fftl", rulePreset: "two-shoot-fftl",
    targets: [{ name: "Composée", kind: "composite", positionCodes: ["A"], arrowsAllowed: "", stopAfterScoringHit: "", scoreAggregation: "", components: [{ name: "", positionCode: "A", arrowsAllowed: "" }] }],
  });
  assert.equal(snapshot.targets[0]?.components[0]?.component.name, "");
  assert.throws(() => buildTrainingCourseSnapshot({ ...base, regulation: "fed-fftl", rulePreset: "two-shoot-fftl", targets: [{ ...base.targets[0], positionCodes: [] }] }), /voies de comptabilisation/);
});

test("rejects impossible calendar dates instead of accepting date-shaped strings", () => {
  for (const sessionDate of ["2026-02-29", "2026-13-01", "2026-04-31", "2026-1-01"]) {
    assert.throws(() => buildTrainingCourseSnapshot({ ...base, sessionDate, regulation: "fed-fftl", rulePreset: "two-shoot-fftl" }), /date de la séance est invalide/);
  }
});

test("requires every planned target to be configured before course validation", () => {
  assert.throws(() => buildTrainingCourseSnapshot({
    ...base,
    regulation: "fed-fftl",
    rulePreset: "animal-round",
    targetCount: 2,
    targets: [base.targets[0]],
  }), /Renseignez toutes les cibles prévues/);
});

test("preserves the V1 open-course mode without imposing a planned target count", () => {
  const snapshot = buildTrainingCourseSnapshot({ ...base, regulation: "fed-fftl", rulePreset: "animal-round", targetMode: "open" });
  assert.equal(snapshot.course.targetMode, "open");
  assert.equal(snapshot.course.targetCount, undefined);
});
test("enforces the planned target count for fixed courses", () => {
  assert.throws(() => buildTrainingCourseSnapshot({ ...base, regulation: "fed-fftl", rulePreset: "two-shoot-fftl", targetCount: 0 }), /nombre de cibles prévu/);
  assert.throws(() => buildTrainingCourseSnapshot({ ...base, regulation: "fed-fftl", rulePreset: "two-shoot-fftl", targetCount: 0, targets: [{ ...base.targets[0], name: "Cible 1" }, { ...base.targets[0], name: "Cible 2" }] }), /nombre de cibles prévu/);
});

test("preserves optional private photo paths for targets and components", () => {
  const snapshot = buildTrainingCourseSnapshot({
    ...base,
    regulation: "fed-fftl", rulePreset: "animal-round",
    targets: [{
      ...base.targets[0],
      photoPath: "account/session/course/target.webp",
    }],
  });
  assert.equal(snapshot.targets[0]?.target.photoPath, "account/session/course/target.webp");

  const composite = buildTrainingCourseSnapshot({
    ...base,
    regulation: "fed-fftl", rulePreset: "animal-round",
    targets: [{
      name: "Cible composée",
      kind: "composite",
      positionCodes: ["A"],
      arrowsAllowed: "",
      stopAfterScoringHit: "",
      scoreAggregation: "",
      components: [{ name: "Corps", positionCode: "A", arrowsAllowed: "", photoPath: "account/session/course/component.webp" }],
    }],
  });
  assert.equal(composite.targets[0]?.components[0]?.component.photoPath, "account/session/course/component.webp");
});

test("supports Amical regulation independently from the shooting format", () => {
  const snapshot = buildTrainingCourseSnapshot({ ...base, regulation: "amical", rulePreset: "two-shoot-fftl" });
  assert.equal(snapshot.rulesetSnapshot?.rulesetName, "Amical");
  assert.equal(snapshot.rulesetSnapshot?.federationId, undefined);
  assert.equal(snapshot.course.rulesetId, "training-amical-two-shoot-fftl");
  assert.equal(snapshot.course.shootingFormatId, "seed-format-two-shoot");
  assert.equal(snapshot.course.scoringCategoryId, "training-amical-category-two-shoot-fftl");
});

test("builds a Free Format course without assigning it a standard shooting preset", () => {
  const source = buildTrainingCourseSnapshot({ ...base, regulation: "amical", rulePreset: "two-shoot-fftl" });
  const template = structuredClone(source.rulesetSnapshot!);
  template.rulesetId = "free-format-owner-template";
  template.rulesetName = "Parcours forêt personnel";
  template.configuration.shootingFormats = [{
    ...template.configuration.shootingFormats![0],
    id: "free-format-forest",
    code: "FREE_FORMAT_FOREST",
    name: "Forêt 3 flèches",
    arrowsPerShootingUnit: 3,
    scoreAggregation: "first_hit",
    stopAfterScoringHit: true,
    additionalRules: { maxComponents: 3, maxTotalArrows: 3 },
  }];

  const snapshot = buildTrainingCourseSnapshot({
    ...base,
    regulation: "amical",
    rulesetTemplateSnapshot: template,
    shootingFormatId: "free-format-forest",
  });

  assert.equal(snapshot.course.shootingFormatId, "free-format-forest");
  assert.equal(snapshot.rulesetSnapshot?.rulesetId, "free-format-owner-template");
  assert.equal(snapshot.rulesetSnapshot?.configuration.shootingFormats?.[0]?.name, "Forêt 3 flèches");
  assert.equal(snapshot.rulesetSnapshot?.configuration.shootingFormats?.[0]?.scoreAggregation, "first_hit");
});

test("requires an explicit standard preset or a saved Free Format snapshot", () => {
  assert.throws(() => buildTrainingCourseSnapshot({ ...base, regulation: "amical" }), /Choisissez un format de tir/);
});

test("continues target numbering when appending to an existing Open course", () => {
  const snapshot = buildTrainingCourseSnapshot({
    ...base,
    targetMode: "open",
    targetStartNumber: 8,
    regulation: "fed-fftl",
    rulePreset: "animal-round",
  });
  assert.equal(snapshot.targets[0]?.target.number, "9");
});


test("builds a course from a private ruleset snapshot with the selected format, category and target configuration", () => {
  const source = buildTrainingCourseSnapshot({ ...base, regulation: "fed-fftl", rulePreset: "two-shoot-fftl" });
  const template = structuredClone(source.rulesetSnapshot!);
  template.rulesetId = "private-archer-ruleset";
  template.rulesetName = "Mon règlement personnel";
  template.configuration.targetTypes = [
    { id: "type-paper", code: "PAPER", name: "Cible papier", category: "paper" },
    { id: "type-custom-3d", code: "CUSTOM_3D", name: "Cible 3D personnalisée", category: "3d" },
  ];
  template.configuration.targetConfigurations = [
    { id: "paper-config", targetTypeId: "type-paper", code: "PAPER_A", name: "Papier A" },
    { id: "custom-3d-config", targetTypeId: "type-custom-3d", code: "ANIMAL_A", name: "Animal A" },
  ];
  template.configuration.categories = [
    { id: "category-adult", code: "ADULT", name: "Adultes" },
    { id: "category-youth", code: "YOUTH", name: "Jeunes" },
  ];
  template.configuration.targetZones = [
    { id: "custom-kill", targetTypeId: "type-custom-3d", code: "KILL", name: "Kill", order: 1 },
  ];
  template.configuration.scoringRules = [
    { id: "adult-kill", categoryId: "category-adult", targetTypeId: "type-custom-3d", targetZoneId: "custom-kill", result: "hit", points: 25 },
    { id: "youth-kill", categoryId: "category-youth", targetTypeId: "type-custom-3d", targetZoneId: "custom-kill", result: "hit", points: 20 },
  ];
  template.configuration.shootingFormats = [
    { ...template.configuration.shootingFormats![0], id: "custom-format-one", code: "CUSTOM_ONE", name: "Format personnalisé 1" },
    { ...template.configuration.shootingFormats![0], id: "custom-format-two", code: "CUSTOM_TWO", name: "Format personnalisé 2", scoreAggregation: "first_hit" },
  ];

  const snapshot = buildTrainingCourseSnapshot({
    ...base,
    regulation: "fed-fftl",
    rulePreset: "two-shoot-fftl",
    rulesetTemplateSnapshot: template,
    shootingFormatId: "custom-format-two",
    scoringCategoryId: "category-youth",
    targets: [{
      ...base.targets[0],
      targetTypeId: "type-custom-3d",
      targetConfigurationId: "custom-3d-config",
    }],
  });

  assert.equal(snapshot.rulesetSnapshot?.rulesetId, "private-archer-ruleset");
  assert.equal(snapshot.rulesetSnapshot?.rulesetName, "Mon règlement personnel");
  assert.equal(snapshot.course.shootingFormatId, "custom-format-two");
  assert.equal(snapshot.course.scoringCategoryId, "category-youth");
  assert.equal(snapshot.targets[0]?.target.targetTypeId, "type-custom-3d");
  assert.equal(snapshot.targets[0]?.target.targetConfigurationId, "custom-3d-config");
  assert.equal(snapshot.targets[0]?.targetType?.id, "type-custom-3d");
  assert.equal(snapshot.rulesetSnapshot?.configuration.scoringRules.find((rule) => rule.categoryId === "category-youth")?.points, 20);
  assert.notEqual(snapshot.rulesetSnapshot?.configuration, template.configuration);
  snapshot.rulesetSnapshot!.configuration.targetZones[0]!.name = "Zone modifiée dans le parcours";
  assert.equal(template.configuration.targetZones[0]?.name, "Kill");
  assert.notEqual(snapshot.rulesetSnapshot?.id, template.id);
  assert.equal(snapshot.rulesetSnapshot?.courseId, base.courseId);
});
