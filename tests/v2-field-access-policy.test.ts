import assert from "node:assert/strict";
import test from "node:test";
import {
  ARCHER_FIELD_POLICIES,
  ORGANIZATION_FIELD_POLICIES,
  resolveFieldAccess,
  updateConfigurableAudiences,
  validateFieldAccessPolicy,
} from "../lib/v2/access/field-access-policy";

test("mandatory public organization identity fields cannot be hidden", () => {
  for (const field of [
    "displayName",
    "acronym",
    "initials",
    "city",
    "currentPresidentName",
    "publicContactEmail",
  ] as const) {
    assert.deepEqual(
      resolveFieldAccess(ORGANIZATION_FIELD_POLICIES[field], { audiences: [] }),
      { allowed: true, reason: "required_public" },
    );
  }
});

test("an Archer can hide their birth date from other Archers and visitors", () => {
  const policy = ARCHER_FIELD_POLICIES.birthDate;
  assert.equal(
    resolveFieldAccess(policy, { audiences: ["public"] }).allowed,
    false,
  );
  assert.equal(
    resolveFieldAccess(policy, { audiences: ["other_archers"], purpose: "profile_display" }).allowed,
    false,
  );
  assert.equal(
    resolveFieldAccess(policy, { audiences: ["public"], purpose: "competition_category" }).allowed,
    false,
  );
});

test("affiliated organization can read birth date only for competition category", () => {
  const policy = ARCHER_FIELD_POLICIES.birthDate;
  assert.deepEqual(
    resolveFieldAccess(policy, {
      audiences: ["affiliated_organization"],
      purpose: "competition_category",
    }),
    { allowed: true, reason: "audience_match" },
  );
  assert.deepEqual(
    resolveFieldAccess(policy, {
      audiences: ["affiliated_organization"],
      purpose: "profile_display",
    }),
    { allowed: false, reason: "purpose_not_authorized" },
  );
});

test("owner can always read their own field without broadening other audiences", () => {
  assert.deepEqual(
    resolveFieldAccess(ARCHER_FIELD_POLICIES.streetAddress, {
      isOwner: true,
      audiences: [],
    }),
    { allowed: true, reason: "owner" },
  );
  assert.equal(
    resolveFieldAccess(ARCHER_FIELD_POLICIES.streetAddress, {
      audiences: ["central_operations"],
    }).allowed,
    false,
  );
});

test("restricted policies require a valid audience and purpose", () => {
  assert.equal(
    validateFieldAccessPolicy({
      kind: "restricted",
      audiences: ["affiliated_organization"],
      purposes: ["competition_category"],
    }),
    true,
  );
  assert.equal(
    validateFieldAccessPolicy({
      kind: "restricted",
      audiences: ["affiliated_organization", "affiliated_organization"],
      purposes: ["competition_category"],
    }),
    false,
  );
  assert.equal(
    validateFieldAccessPolicy({
      kind: "owner_configurable",
      audiences: ["unknown_audience"],
    }),
    false,
  );
});

test("owner-configurable contact details can be shared selectively", () => {
  const policy = ORGANIZATION_FIELD_POLICIES.publicPhone;
  assert.equal(
    resolveFieldAccess(policy, { audiences: ["public"], purpose: "profile_display" }).allowed,
    true,
  );
  assert.equal(
    resolveFieldAccess(policy, { audiences: ["public"], purpose: "account_support" }).allowed,
    false,
  );
});


test("owner may opt into public birth-date visibility without removing organization access", () => {
  const policy = {
    ...ARCHER_FIELD_POLICIES.birthDate,
    enabledAudiences: ["public" as const],
  };
  assert.equal(
    resolveFieldAccess(policy, { audiences: ["public"], purpose: "competition_category" }).allowed,
    true,
  );
  assert.equal(
    resolveFieldAccess(policy, { audiences: ["affiliated_organization"], purpose: "competition_category" }).allowed,
    true,
  );
  assert.equal(
    resolveFieldAccess(policy, { audiences: ["public"], purpose: "profile_display" }).allowed,
    false,
  );
});

test("owner-configurable restricted policies cannot weaken mandatory audiences", () => {
  const policy = {
    kind: "owner_configurable_restricted",
    requiredAudiences: ["affiliated_organization"],
    configurableAudiences: ["public", "other_archers"],
    enabledAudiences: ["public"],
    purposes: ["competition_category"],
  };
  assert.equal(validateFieldAccessPolicy(policy), true);
  assert.equal(validateFieldAccessPolicy({
    ...policy,
    enabledAudiences: ["central_operations"],
  }), false);
  assert.equal(validateFieldAccessPolicy({
    ...policy,
    requiredAudiences: ["public"],
  }), false);
});


test("privacy settings update only optional audiences and preserve required access", () => {
  const updated = updateConfigurableAudiences(ARCHER_FIELD_POLICIES.birthDate, ["public"]);
  assert.deepEqual(updated.kind === "owner_configurable_restricted" ? updated.enabledAudiences : [], ["public"]);
  assert.deepEqual(
    updated.kind === "owner_configurable_restricted" ? updated.requiredAudiences : [],
    ["affiliated_organization"],
  );
  assert.throws(
    () => updateConfigurableAudiences(ARCHER_FIELD_POLICIES.birthDate, ["affiliated_organization"]),
    /Invalid configurable audience selection/,
  );
  assert.throws(
    () => updateConfigurableAudiences(ARCHER_FIELD_POLICIES.birthDate, ["public", "public"]),
    /Invalid configurable audience selection/,
  );
});

test("Archer name and city are public by default; department and country remain private", () => {
  for (const field of ["firstName", "lastName", "city"] as const) {
    const policy = ARCHER_FIELD_POLICIES[field];
    assert.equal(policy.kind, "owner_configurable_restricted");
    assert.equal(resolveFieldAccess(policy, { audiences: ["public"], purpose: "profile_display" }).allowed, true);
    assert.equal(resolveFieldAccess(policy, { audiences: ["other_archers"], purpose: "profile_display" }).allowed, true);
    const hidden = updateConfigurableAudiences(policy, []);
    assert.equal(resolveFieldAccess(hidden, { audiences: ["public"], purpose: "profile_display" }).allowed, false);
  }
  for (const field of ["department", "country"] as const) {
    const policy = ARCHER_FIELD_POLICIES[field];
    assert.equal(resolveFieldAccess(policy, { audiences: ["public"], purpose: "profile_display" }).allowed, false);
    assert.equal(resolveFieldAccess(policy, { audiences: ["other_archers"], purpose: "profile_display" }).allowed, false);
  }
});

test("Archer contact email is always available to the affiliated organization but never public or shared with other Archers", () => {
  const policy = ARCHER_FIELD_POLICIES.contactEmail;
  assert.equal(resolveFieldAccess(policy, { audiences: ["public"], purpose: "membership_administration" }).allowed, false);
  assert.equal(resolveFieldAccess(policy, { audiences: ["other_archers"], purpose: "membership_administration" }).allowed, false);
  assert.equal(resolveFieldAccess(policy, { audiences: ["affiliated_organization"], purpose: "membership_administration" }).allowed, true);
  assert.equal(resolveFieldAccess(policy, { audiences: ["affiliated_organization"], purpose: "profile_display" }).allowed, false);
  assert.equal(policy.kind === "owner_configurable_restricted" ? policy.configurableAudiences.length : -1, 0);
});

test("photo and federation license numbers follow the same affiliation-only default and explicit display consent", () => {
  for (const field of ["profilePhoto", "licenseNumbers"] as const) {
    const policy = ARCHER_FIELD_POLICIES[field];
    assert.equal(resolveFieldAccess(policy, { audiences: ["public"], purpose: "profile_display" }).allowed, false);
    assert.equal(resolveFieldAccess(policy, { audiences: ["affiliated_organization"], purpose: "membership_administration" }).allowed, true);
    const shared = updateConfigurableAudiences(policy, ["public"]);
    assert.equal(resolveFieldAccess(shared, { audiences: ["public"], purpose: "profile_display" }).allowed, true);
    assert.equal(resolveFieldAccess(shared, { audiences: ["affiliated_organization"], purpose: "membership_administration" }).allowed, true);
  }
});
