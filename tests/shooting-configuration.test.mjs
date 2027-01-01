import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import ts from "typescript";

const source = await fs.readFile(new URL("../lib/data/shooting-configuration.ts", import.meta.url), "utf8");
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const { resolveShootingConfiguration, resolveArrowPoints, resolveShootingUnitArrowLimit, resolveMaximumShootingUnits, resolveMaximumTotalArrows, resolveSequenceArrowNumber, selectShootingFormat } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

test("component-position values override target, format, and ruleset defaults", () => {
  const resolved = resolveShootingConfiguration({
    componentPosition: { id: "cp", targetComponentId: "c", targetPositionId: "p", order: 1, arrowsAllowed: 2, createdAt: "now" },
    targetConfiguration: { id: "tc", activityTargetId: "t", shootingFormatId: "f", arrowsAllowed: 3, stopAfterScoringHit: true, scoreAggregation: "highest", spotCounting: { enabled: true }, createdAt: "now" },
      format: { id: "f", rulesetId: "r", code: "F", name: "Format", arrowsPerShootingUnit: 4, stopAfterScoringHit: false, scoreAggregation: "sum", spotCounting: { enabled: false, maxPerComponent: 5 }, isActive: true, createdAt: "now" },
    rulesetSnapshot: { id: "s", courseId: "c", rulesetId: "r", rulesetName: "Rules", rulesetVersion: "1", capturedAt: "now", createdAt: "now", configuration: { scoringRules: [], targetZones: [], additionalRules: { arrowsPerShootingUnit: 5 } } },
  });
  assert.equal(resolved.arrowsAllowed, 2);
  assert.equal(resolved.stopAfterScoringHit, true);
  assert.equal(resolved.scoreAggregation, "sum", "legacy unsupported values normalize to sum");
  assert.equal(resolved.spotCounting.enabled, true);
  assert.equal(resolved.spotCounting.maxPerComponent, 5, "a partial local override keeps the inherited per-component maximum");
});

test("format values override ruleset defaults when no local values exist", () => {
  const resolved = resolveShootingConfiguration({
    format: { id: "f", rulesetId: "r", code: "F", name: "Format", arrowsPerShootingUnit: 4, stopAfterScoringHit: false, scoreAggregation: "sum", spotCounting: { enabled: true, maxPerComponent: 3 }, isActive: true, createdAt: "now" },
    rulesetSnapshot: { id: "s", courseId: "c", rulesetId: "r", rulesetName: "Rules", rulesetVersion: "1", capturedAt: "now", createdAt: "now", configuration: { scoringRules: [], targetZones: [], additionalRules: { arrowsPerShootingUnit: 5, stopAfterScoringHit: true } } },
  });
  assert.equal(resolved.arrowsAllowed, 4);
  assert.equal(resolved.stopAfterScoringHit, false);
  assert.deepEqual(resolved.spotCounting, { enabled: true, maxPerComponent: 3 });
});

test("ruleset defaults remain available as the final fallback", () => {
  const resolved = resolveShootingConfiguration({
    rulesetSnapshot: { id: "s", courseId: "c", rulesetId: "r", rulesetName: "Rules", rulesetVersion: "1", capturedAt: "now", createdAt: "now", configuration: { scoringRules: [], targetZones: [], additionalRules: { arrowsPerShootingUnit: 6, stopAfterScoringHit: true, scoreAggregation: "custom", spotCounting: { enabled: true, maxPerComponent: 2 } } } },
  });
  assert.equal(resolved.arrowsAllowed, 6);
  assert.equal(resolved.stopAfterScoringHit, true);
  assert.equal(resolved.scoreAggregation, "sum", "legacy unsupported values normalize to sum");
  assert.deepEqual(resolved.spotCounting, { enabled: true, maxPerComponent: 2 });
});


test("first-hit aggregation is preserved as the Animal Round scoring mode", () => {
  const resolved = resolveShootingConfiguration({
    format: { id: "f", rulesetId: "r", code: "AR", name: "Animal Round", arrowsPerShootingUnit: 3, stopAfterScoringHit: false, scoreAggregation: "first_hit", spotCounting: { enabled: false }, isActive: true, createdAt: "now" },
  });
  assert.equal(resolved.scoreAggregation, "first_hit");
});


test("a score sheet selects only its exact frozen shooting format", () => {
  const formats = [{ id: "format-a", name: "Somme" }, { id: "format-b", name: "Animal Round" }];
  assert.equal(selectShootingFormat(formats, "format-b"), formats[1]);
  assert.equal(selectShootingFormat(formats, "missing-format"), undefined, "a missing reference must not fall back to another format");
  assert.equal(selectShootingFormat(formats), undefined, "an absent reference must remain unresolved");
});

test("FFTA Two-shoot applies the distinct first- and second-arrow scale", () => {
  const format = {
    arrowScoringOverrides: [
      { shotNumber: 2, targetZoneId: "vital-kill", points: 15 },
      { shotNumber: 2, targetZoneId: "kill", points: 15 },
      { shotNumber: 2, targetZoneId: "wounded", points: 10 },
    ],
  };
  const rules = [
    { categoryId: "all", targetTypeId: "3d", targetZoneId: "vital-kill", points: 20 },
    { categoryId: "all", targetTypeId: "3d", targetZoneId: "kill", points: 20 },
    { categoryId: "all", targetTypeId: "3d", targetZoneId: "wounded", points: 15 },
  ];
  const score = (shotNumber, zone) => resolveArrowPoints({
    format, rules, categoryId: "all", targetTypeId: "3d", targetZoneId: zone, shotNumber,
  });
  assert.equal(score(1, "kill"), 20);
  assert.equal(score(1, "vital-kill"), 20);
  assert.equal(score(1, "wounded"), 15);
  assert.equal(score(2, "kill"), 15);
  assert.equal(score(2, "vital-kill"), 15);
  assert.equal(score(2, "wounded"), 10);
  const twoPositions = [{ arrowsAllowed: 1 }, { arrowsAllowed: 1 }];
  const firstPositionArrow = resolveSequenceArrowNumber(twoPositions, 0, 1);
  const secondPositionArrow = resolveSequenceArrowNumber(twoPositions, 1, 1);
  assert.equal(score(firstPositionArrow, "kill"), 20);
  assert.equal(score(secondPositionArrow, "kill"), 15);
  assert.equal(score(secondPositionArrow, "wounded"), 10);
});

test("FFTL Two-shoot retains its fixed 10/8/5 scale on both arrows", () => {
  const rules = [
    { categoryId: "all", targetTypeId: "3d", targetZoneId: "vital-kill", points: 10 },
    { categoryId: "all", targetTypeId: "3d", targetZoneId: "kill", points: 8 },
    { categoryId: "all", targetTypeId: "3d", targetZoneId: "wounded", points: 5 },
  ];
  for (const shotNumber of [1, 2]) {
    assert.equal(resolveArrowPoints({ rules, categoryId: "all", targetTypeId: "3d", targetZoneId: "vital-kill", shotNumber }), 10);
    assert.equal(resolveArrowPoints({ rules, categoryId: "all", targetTypeId: "3d", targetZoneId: "kill", shotNumber }), 8);
    assert.equal(resolveArrowPoints({ rules, categoryId: "all", targetTypeId: "3d", targetZoneId: "wounded", shotNumber }), 5);
  }
});

test("arrow quotas are distributed across scoring components", () => {
  const animalRound = {
    arrowsPerShootingUnit: 3,
    additionalRules: {
      maxComponents: 3,
      shootingUnitArrowDistribution: { singleUnit: 3, multipleUnits: 1 },
    },
  };
  assert.equal(resolveMaximumShootingUnits(animalRound), 3);
  assert.equal(resolveShootingUnitArrowLimit(animalRound, 1), 3);
  assert.equal(resolveShootingUnitArrowLimit(animalRound, 2), 1);
  assert.equal(resolveShootingUnitArrowLimit(animalRound, 3), 1);

  const twoShoot = {
    arrowsPerShootingUnit: 2,
    additionalRules: {
      maxComponents: 2,
      shootingUnitArrowDistribution: { singleUnit: 2, multipleUnits: 1 },
    },
  };
  assert.equal(resolveMaximumShootingUnits(twoShoot), 2);
  assert.equal(resolveShootingUnitArrowLimit(twoShoot, 1), 2);
  assert.equal(resolveShootingUnitArrowLimit(twoShoot, 2), 1);
  assert.equal(resolveShootingUnitArrowLimit(twoShoot, 2, 2), 2, "an explicit unit-level override is preserved");
  const components = [{ arrowsAllowed: 1 }, { arrowsAllowed: 1 }];
  assert.equal(resolveSequenceArrowNumber(components, 0, 1), 1);
  assert.equal(resolveSequenceArrowNumber(components, 1, 1), 2, "the second component is the second arrow in the target sequence");
  assert.equal(resolveSequenceArrowNumber([{ arrowsAllowed: 1 }, { arrowsAllowed: 1 }, { arrowsAllowed: 1 }], 2, 1), 3, "the third Animal Round component receives the third-arrow scale");
  assert.equal(resolveSequenceArrowNumber([{ arrowsAllowed: 2 }], 0, 2), 2, "two arrows on one unit retain their local sequence rank");
});

test("component limit takes precedence while legacy unit limits remain readable", () => {
  assert.equal(resolveMaximumShootingUnits({
    arrowsPerShootingUnit: 1,
    additionalRules: { maxComponents: 2, maxShootingUnits: 4 },
  }), 2);
  assert.equal(resolveMaximumShootingUnits({
    arrowsPerShootingUnit: 1,
    additionalRules: { maxShootingUnits: 3 },
  }), 3, "older snapshots keep their existing maximum");
});

test("legacy frozen Two-shoot snapshots receive the safe distribution fallback", () => {
  const legacy = { code: "TWO_SHOOT", arrowsPerShootingUnit: 2 };
  assert.equal(resolveMaximumShootingUnits(legacy), 2);
  assert.equal(resolveMaximumTotalArrows(legacy), 2);
  assert.equal(resolveShootingUnitArrowLimit(legacy, 1), 2);
  assert.equal(resolveShootingUnitArrowLimit(legacy, 2), 1);
  const legacyAnimal = { code: "IFAA_ANIMAL_ROUND", arrowsPerShootingUnit: 3 };
  assert.equal(resolveMaximumShootingUnits(legacyAnimal), 3);
  assert.equal(resolveMaximumTotalArrows(legacyAnimal), 3);
  assert.equal(resolveShootingUnitArrowLimit(legacyAnimal, 1), 3);
  assert.equal(resolveShootingUnitArrowLimit(legacyAnimal, 3), 1);
  const nameOnlyLegacy = { name: "Two-shoot", arrowsPerShootingUnit: 2 };
  assert.equal(resolveMaximumShootingUnits(nameOnlyLegacy), 2);
  assert.equal(resolveShootingUnitArrowLimit(nameOnlyLegacy, 2), 1);
});
