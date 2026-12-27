import assert from "node:assert/strict";
import test from "node:test";
import {
  addCustomStatutoryOffice,
  assignStatutoryOfficeHolder,
  createDefaultStatutoryBoardComposition,
  removeStatutoryOffice,
  renameStatutoryOffice,
  StatutoryBoardCompositionError,
  validateStatutoryBoardComposition,
} from "../lib/v2/organizations/statutory-board";
const accountId = "10000000-0000-4000-8000-000000000001";
test("provides an editable standard board template with unassigned officeholders", () => {
  const composition = createDefaultStatutoryBoardComposition();
  assert.equal(composition.schemaVersion, 1);
  assert.deepEqual(composition.offices.map(({ id }) => id), [
    "president", "vice-president", "secretary", "secretary-adjunct", "treasurer", "treasurer-adjunct",
  ]);
  assert.ok(composition.offices.every(({ holderAccountId }) => holderAccountId === null));
  validateStatutoryBoardComposition(composition);
});
test("supports adding, renaming and removing custom statutory offices", () => {
  const initial = createDefaultStatutoryBoardComposition();
  const added = addCustomStatutoryOffice(initial, { id: "member-at-large", label: "Membre du bureau" });
  const renamed = renameStatutoryOffice(added, "member-at-large", "Administrateur");
  const removed = removeStatutoryOffice(renamed, "member-at-large");
  assert.equal(added.offices.length, initial.offices.length + 1);
  assert.equal(renamed.offices.at(-1)?.label, "Administrateur");
  assert.equal(removed.offices.length, initial.offices.length);
  assert.equal(initial.offices.length, 6, "operations do not mutate their input");
});
test("allows a statutory office to be assigned independently of app permissions", () => {
  const composition = createDefaultStatutoryBoardComposition();
  const assigned = assignStatutoryOfficeHolder(composition, "secretary", accountId);
  assert.equal(assigned.offices.find(({ id }) => id === "secretary")?.holderAccountId, accountId);
  assert.equal(composition.offices.find(({ id }) => id === "secretary")?.holderAccountId, null);
});
test("allows an organization to replace the suggested template entirely", () => {
  const template = createDefaultStatutoryBoardComposition();
  const customOnly = removeStatutoryOffice(
    removeStatutoryOffice(
      removeStatutoryOffice(
        removeStatutoryOffice(
          removeStatutoryOffice(template, "president"),
          "vice-president",
        ),
        "secretary",
      ),
      "secretary-adjunct",
    ),
    "treasurer",
  );
  assert.deepEqual(customOnly.offices.map(({ id }) => id), ["treasurer-adjunct"]);
  const replaced = addCustomStatutoryOffice(customOnly, { id: "coordinator", label: "Coordinateur" });
  validateStatutoryBoardComposition(replaced);
});
test("rejects duplicate or malformed offices and prevents an empty composition", () => {
  const composition = createDefaultStatutoryBoardComposition();
  assert.throws(
    () => addCustomStatutoryOffice(composition, { id: "secretary", label: "Secrétaire bis" }),
    /existe déjà/,
  );
  assert.throws(
    () => addCustomStatutoryOffice(composition, { id: "auditor", label: "A" }),
    /2 à 100 caractères/,
  );
  assert.throws(
    () => assignStatutoryOfficeHolder(composition, "secretary", "invalid"),
    /identifiant valide/,
  );
  const onlyOffice = { schemaVersion: 1 as const, offices: [composition.offices[0]] };
  assert.throws(() => removeStatutoryOffice(onlyOffice, "president"), /au moins une fonction/);
});
test("validates a generic statutory structure without requiring a statutory President", () => {
  const custom = {
    schemaVersion: 1 as const,
    offices: [{ id: "college", label: "Collège de gestion", holderAccountId: accountId, source: "custom" as const }],
  };
  assert.doesNotThrow(() => validateStatutoryBoardComposition(custom));
  assert.throws(
    () => validateStatutoryBoardComposition({
      schemaVersion: 1,
      offices: [...custom.offices, custom.offices[0]],
    }),
    /identifiant en double/,
  );
});
