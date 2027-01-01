import assert from "node:assert/strict";
import test from "node:test";
import { getParisDateInputValue } from "../lib/v2/organizations/date-utils";

test("uses the Paris calendar date around UTC midnight", () => {
  assert.equal(getParisDateInputValue(new Date("2026-12-27T22:59:00.000Z")), "2026-12-27");
  assert.equal(getParisDateInputValue(new Date("2026-12-27T23:00:00.000Z")), "2026-12-28");
});

test("handles summer daylight-saving time in Paris", () => {
  assert.equal(getParisDateInputValue(new Date("2027-07-01T22:00:00.000Z")), "2027-07-02");
});

test("rejects an invalid date input", () => {
  assert.throws(() => getParisDateInputValue(new Date("invalid")), RangeError);
});
