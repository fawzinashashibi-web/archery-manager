import assert from "node:assert/strict";
import test from "node:test";
import { resignFromOrganization, OrganizationMemberAdminError, type OrganizationMemberAdminRpcClient } from "../lib/v2/organizations/member-admin-service";
const organizationId = "52000000-0000-4000-8000-000000000001";
function client(error: { message: string; code?: string } | null = null): OrganizationMemberAdminRpcClient & { calls: Array<{ name: string; args?: Record<string, unknown> }> } {
  const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
  return { calls, rpc: async (name, args) => { calls.push({ name, args }); return { data: null, error }; } };
}
test("submits a self-service resignation with its effective date", async () => {
  const c = client();
  await resignFromOrganization(c, organizationId, "2026-12-27");
  assert.deepEqual(c.calls, [{ name: "resign_from_organization", args: { p_organization_id: organizationId, p_effective_on: "2026-12-27" } }]);
});
test("rejects malformed or future resignation dates before calling the database", async () => {
  const c = client();
  await assert.rejects(resignFromOrganization(c, "bad", "2026-12-27"), OrganizationMemberAdminError);
  await assert.rejects(resignFromOrganization(c, organizationId, "2026-02-31"), OrganizationMemberAdminError);
  await assert.rejects(resignFromOrganization(c, organizationId, "2999-01-01"), OrganizationMemberAdminError);
  assert.equal(c.calls.length, 0);
});
test("preserves authorization and membership errors from the database", async () => {
  const c = client({ message: "No active membership exists", code: "P0002" });
  await assert.rejects(resignFromOrganization(c, organizationId, "2026-12-27"), (error: unknown) =>
    error instanceof OrganizationMemberAdminError && error.code === "P0002");
});
test("uses the Paris calendar date when validating a resignation near midnight UTC", async () => {
  const c = client();
  const parisMidnightBoundary = new Date("2027-01-01T23:30:00.000Z"); // 00:30 on 2 January in Paris.
  await resignFromOrganization(c, organizationId, "2027-01-02", parisMidnightBoundary);
  await assert.rejects(
    resignFromOrganization(c, organizationId, "2027-01-03", parisMidnightBoundary),
    OrganizationMemberAdminError,
  );
  assert.equal(c.calls.length, 1);
});
