import assert from "node:assert/strict";
import test from "node:test";
import { listMyMembershipApplications, submitMembershipApplication, MembershipApplicationServiceError, type MembershipApplicationRpcClient } from "../lib/v2/organizations/membership-application-service";
const org = "52000000-0000-4000-8000-000000000001";
const offer = "52000000-0000-4000-8000-000000000002";
const app = "52000000-0000-4000-8000-000000000003";
function client(data: unknown): MembershipApplicationRpcClient & { calls: Array<{ name: string; args?: Record<string, unknown> }> } {
 const calls: Array<{ name: string; args?: Record<string, unknown> }> = [];
 return { calls, rpc: async (name,args) => { calls.push({name,args}); return {data,error:null}; } };
}
test("submits an application with the selected public offer", async()=>{
 const c=client(app);
 assert.equal(await submitMembershipApplication(c,org,offer),app);
 assert.equal(c.calls[0].args?.p_selected_offer_id,offer);
});
test("submits without an offer when an organization has no published offers", async()=>{
 const c=client(app);
 assert.equal(await submitMembershipApplication(c,org),app);
 assert.equal(c.calls[0].args?.p_selected_offer_id,null);
});
test("rejects malformed offer identifiers before calling the database",async()=>{
 const c=client(app);
 await assert.rejects(submitMembershipApplication(c,org,"invalid"),MembershipApplicationServiceError);
 assert.equal(c.calls.length,0);
});
test("returns the immutable offer snapshot in personal application history",async()=>{
 const c=client([{
  application_id:app,organization_id:org,organization_name:"Club Test",status:"submitted",
  submitted_at:"2026-12-27T10:00:00Z",decided_at:null,withdrawn_at:null,
  selected_offer_label:"Adulte",selected_offer_amount_cents:8500,
  selected_offer_currency:"EUR",selected_offer_period_label:"Saison 2026-2027"
 }]);
 const history=await listMyMembershipApplications(c);
 assert.equal(history[0].selectedOfferLabel,"Adulte");
 assert.equal(history[0].selectedOfferAmountCents,8500);
});
