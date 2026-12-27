import test from "node:test";
import assert from "node:assert/strict";
import { getMyOrganizationPublicProfile, saveMyOrganizationPublicProfile } from "../lib/v2/organizations/organization-public-profile-service";

const organizationId = "51000000-0000-4000-8000-000000000001";
const profile = {
  organization_id: organizationId, acronym: "CDA", initials: "CDA", city: "Longjumeau",
  current_president_name: "Alex Martin", public_contact_email: "contact@example.test",
  logo_url: null, public_phone: "0102030405", website: "https://example.test",
  description: "Club de tir à l'arc", phone_is_public: false,
  website_is_public: true, description_is_public: false,
};

test("reads and maps organization public profile RPC data", async () => {
  const client = { rpc: async () => ({ data: profile, error: null }) };
  const result = await getMyOrganizationPublicProfile(client, organizationId);
  assert.equal(result.organizationId, organizationId);
  assert.equal(result.currentPresidentName, "Alex Martin");
  assert.equal(result.phoneIsPublic, false);
  assert.equal(result.websiteIsPublic, true);
});

test("saves normalized public identity and independent visibility choices", async () => {
  let call: { name: string; args?: Record<string, unknown> } | undefined;
  const client = { rpc: async (name: string, args?: Record<string, unknown>) => {
    call = { name, args }; return { data: null, error: null };
  } };
  await saveMyOrganizationPublicProfile(client, {
    organizationId, acronym: " CDA ", initials: "CDA", city: " Longjumeau ",
    currentPresidentName: " Alex Martin ", publicContactEmail: " contact@example.test ",
    logoUrl: null, publicPhone: " 0102030405 ", website: "https://example.test",
    description: null, phoneIsPublic: false, websiteIsPublic: true, descriptionIsPublic: false,
  });
  assert.equal(call?.name, "save_my_organization_public_profile");
  assert.equal(call?.args?.p_acronym, "CDA");
  assert.equal(call?.args?.p_phone_is_public, false);
  assert.equal(call?.args?.p_website_is_public, true);
});

test("rejects invalid public email before calling RPC", async () => {
  let called = false;
  const client = { rpc: async () => { called = true; return { data: null, error: null }; } };
  await assert.rejects(() => saveMyOrganizationPublicProfile(client, {
    organizationId, acronym: "CDA", initials: "CDA", city: "Paris",
    currentPresidentName: "Alex Martin", publicContactEmail: "not-an-email",
    logoUrl: null, publicPhone: null, website: null, description: null,
    phoneIsPublic: false, websiteIsPublic: false, descriptionIsPublic: false,
  }), /valid public contact email/);
  assert.equal(called, false);
});

test("rejects non-HTTPS website values", async () => {
  const client = { rpc: async () => ({ data: null, error: null }) };
  await assert.rejects(() => saveMyOrganizationPublicProfile(client, {
    organizationId, acronym: "CDA", initials: "CDA", city: "Paris",
    currentPresidentName: "Alex Martin", publicContactEmail: "contact@example.test",
    logoUrl: null, publicPhone: null, website: "http://example.test", description: null,
    phoneIsPublic: false, websiteIsPublic: false, descriptionIsPublic: false,
  }), /Website URL must use HTTPS/);
});
