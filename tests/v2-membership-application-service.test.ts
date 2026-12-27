import assert from "node:assert/strict";
import test from "node:test";
import {
  listMyMembershipApplications,
  MembershipApplicationServiceError,
  submitMembershipApplication,
  withdrawMembershipApplication,
  type MembershipApplicationRpcClient,
  type MembershipApplicationRpcResult,
} from "../lib/v2/organizations/membership-application-service";

const organizationId = "52000000-0000-4000-8000-000000000001";
const applicationId = "52000000-0000-4000-8000-000000000002";
function fakeClient(response: MembershipApplicationRpcResult): MembershipApplicationRpcClient & { calls: Array<{name:string;args?:Record<string,unknown>}> } {
  const calls: Array<{name:string;args?:Record<string,unknown>}> = [];
  return { calls, rpc: async (name,args) => { calls.push({name,args}); return response; } };
}
test("submits a personal application through the authenticated RPC", async () => {
  const client = fakeClient({data:applicationId,error:null});
  assert.equal(await submitMembershipApplication(client,organizationId),applicationId);
  assert.deepEqual(client.calls,[{name:"submit_organization_membership_application",args:{p_organization_id:organizationId}}]);
});
test("rejects malformed organization identifiers before RPC", async () => {
  const client = fakeClient({data:applicationId,error:null});
  await assert.rejects(submitMembershipApplication(client,"bad-id"),MembershipApplicationServiceError);
  assert.equal(client.calls.length,0);
});
test("rejects malformed submission RPC responses", async () => {
  const client = fakeClient({data:{id:applicationId},error:null});
  await assert.rejects(submitMembershipApplication(client,organizationId),/valid UUID/);
});
test("preserves database authorization errors", async () => {
  const client = fakeClient({data:null,error:{message:"Only a verified organization can receive applications",code:"42501"}});
  await assert.rejects(submitMembershipApplication(client,organizationId),(error:unknown)=>
    error instanceof MembershipApplicationServiceError && error.code==="42501" && error.message.includes("verified"));
});
test("withdraws only the requested application through its scoped RPC", async () => {
  const client = fakeClient({data:null,error:null});
  await withdrawMembershipApplication(client,applicationId);
  assert.deepEqual(client.calls,[{name:"withdraw_organization_membership_application",args:{p_application_id:applicationId}}]);
});
test("rejects malformed application identifiers before withdrawal", async () => {
  const client = fakeClient({data:null,error:null});
  await assert.rejects(withdrawMembershipApplication(client,"not-uuid"),MembershipApplicationServiceError);
  assert.equal(client.calls.length,0);
});
test("lists and validates the authenticated applicant application history", async () => {
  const client = fakeClient({data:[{
    application_id:applicationId,organization_id:organizationId,organization_name:"Club des Archers",
    status:"refused",submitted_at:"2026-12-01T10:00:00Z",decided_at:"2026-12-02T10:00:00Z",withdrawn_at:null,
  }],error:null});
  assert.deepEqual(await listMyMembershipApplications(client),[{
    applicationId,organizationId,organizationName:"Club des Archers",status:"refused",
    submittedAt:"2026-12-01T10:00:00Z",decidedAt:"2026-12-02T10:00:00Z",withdrawnAt:null,
  }]);
  assert.deepEqual(client.calls,[{name:"get_my_organization_membership_applications",args:undefined}]);
});
test("rejects invalid application history payloads", async () => {
  const client = fakeClient({data:[{application_id:applicationId,organization_id:organizationId,
    organization_name:"Club",status:"unknown",submitted_at:"2026-12-01",decided_at:null,withdrawn_at:null}],error:null});
  await assert.rejects(listMyMembershipApplications(client),/invalid application/);
});
