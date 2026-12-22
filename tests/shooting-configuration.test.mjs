import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import ts from "typescript";

const source = await fs.readFile(new URL("../lib/data/shooting-configuration.ts", import.meta.url), "utf8");
const javascript = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 } }).outputText;
const { resolveShootingConfiguration, selectShootingFormat } = await import(`data:text/javascript;base64,${Buffer.from(javascript).toString("base64")}`);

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
