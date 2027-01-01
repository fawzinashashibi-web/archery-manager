import assert from "node:assert/strict";
import test from "node:test";
import {
  canManageOrganizationMembershipApplications,
  listPendingOrganizationApplications,
  MembershipApplicationAdminError,
  recordPriorCollegialApplicationDecision,
  type MembershipApplicationAdminRpcClient,
} from "../lib/v2/organizations/membership-application-admin-service";
const organizationId="52000000-0000-4000-8000-000000000001";
const applicationId="52000000-0000-4000-8000-000000000002";
const decisionId="52000000-0000-4000-8000-000000000003";
function client(data:unknown,error:{message:string;code?:string}|null=null): MembershipApplicationAdminRpcClient & {calls:Array<{name:string;args?:Record<string,unknown>}>} {
 const calls:Array<{name:string;args?:Record<string,unknown>}>= [];
 return {calls,rpc:async(name,args)=>{calls.push({name,args});return {data,error};}};
}
test("reads the pending queue and immutable selected-offer snapshot through its Secretary-scoped RPC",async()=>{
 const c=client([{application_id:applicationId,applicant_account_id:decisionId,applicant_email:"archer@example.test",submitted_at:"2026-12-01T10:00:00Z",selected_offer_label:"Adulte",selected_offer_amount_cents:12500,selected_offer_currency:"EUR",selected_offer_period_label:"Saison 2026–2027"}]);
 assert.deepEqual(await listPendingOrganizationApplications(c,organizationId),[{applicationId,applicantAccountId:decisionId,applicantEmail:"archer@example.test",submittedAt:"2026-12-01T10:00:00Z",selectedOfferLabel:"Adulte",selectedOfferAmountCents:12500,selectedOfferCurrency:"EUR",selectedOfferPeriodLabel:"Saison 2026–2027"}]);
 assert.deepEqual(c.calls,[{name:"get_organization_membership_application_queue",args:{p_organization_id:organizationId}}]);
});
test("keeps applicant email nullable when the Archer has not shared it with the Organization",async()=>{
 const c=client([{application_id:applicationId,applicant_account_id:decisionId,applicant_email:null,submitted_at:"2026-12-01T10:00:00Z",selected_offer_label:null,selected_offer_amount_cents:null,selected_offer_currency:null,selected_offer_period_label:null}]);
 assert.equal((await listPendingOrganizationApplications(c,organizationId))[0].applicantEmail,null);
});
test("accepts applications without a selected offer and rejects malformed snapshots",async()=>{
 const emptyOffer=client([{application_id:applicationId,applicant_account_id:decisionId,applicant_email:"archer@example.test",submitted_at:"2026-12-01T10:00:00Z",selected_offer_label:null,selected_offer_amount_cents:null,selected_offer_currency:null,selected_offer_period_label:null}]);
 assert.equal((await listPendingOrganizationApplications(emptyOffer,organizationId))[0].selectedOfferLabel,null);
 await assert.rejects(listPendingOrganizationApplications(client([{application_id:applicationId,applicant_account_id:decisionId,applicant_email:"archer@example.test",submitted_at:"2026-12-01T10:00:00Z",selected_offer_label:42,selected_offer_amount_cents:null,selected_offer_currency:null,selected_offer_period_label:null}]),organizationId),/invalid application/);
});
test("rejects malformed queue identifiers and payloads",async()=>{
 await assert.rejects(listPendingOrganizationApplications(client([]),"bad"),MembershipApplicationAdminError);
 await assert.rejects(listPendingOrganizationApplications(client([{application_id:applicationId}]),organizationId),/invalid application/);
});
test("preserves Secretary authorization errors",async()=>{
 const c=client(null,{message:"Only the active Secretary may view the queue",code:"42501"});
 await assert.rejects(listPendingOrganizationApplications(c,organizationId),(e:unknown)=>e instanceof MembershipApplicationAdminError&&e.code==="42501");
});
test("records an already-approved collegial decision and admission in one RPC",async()=>{
 const c=client(decisionId);
 assert.equal(await recordPriorCollegialApplicationDecision(c,{applicationId,outcome:"approved",decidedOn:"2026-12-01",competentBody:"Conseil d’administration",sourceReference:"PV-2026-12",membershipEffectiveOn:"2026-12-01"}),decisionId);
 assert.deepEqual(c.calls,[{name:"record_organization_application_decision_and_admission",args:{
  p_application_id:applicationId,p_decision_outcome:"approved",p_decided_on:"2026-12-01",
  p_competent_body:"Conseil d’administration",p_source_reference:"PV-2026-12",p_membership_effective_on:"2026-12-01",
 }}]);
});
test("records refusal without creating a membership",async()=>{
 const c=client(decisionId);
 await recordPriorCollegialApplicationDecision(c,{applicationId,outcome:"refused",decidedOn:"2026-12-01",competentBody:"Conseil"});
 assert.equal(c.calls[0].args?.p_decision_outcome,"refused");
 assert.equal(c.calls[0].args?.p_membership_effective_on,null);
});
test("rejects incomplete or inconsistent decision data before RPC",async()=>{
 const c=client(decisionId);
 await assert.rejects(recordPriorCollegialApplicationDecision(c,{applicationId,outcome:"approved",decidedOn:"2026-12-01",competentBody:"Conseil"}),/requires a membership effective date/);
 await assert.rejects(recordPriorCollegialApplicationDecision(c,{applicationId,outcome:"approved",decidedOn:"2026-12-02",competentBody:"Conseil",membershipEffectiveOn:"2026-12-01"}),/cannot precede/);
 await assert.rejects(recordPriorCollegialApplicationDecision(c,{applicationId,outcome:"refused",decidedOn:"2026-12-01",competentBody:"Conseil",membershipEffectiveOn:"2026-12-02"}),/cannot have a membership effective date/);
 assert.equal(c.calls.length,0);
});
test("checks whether the current account has active Secretary administration rights",async()=>{
 const c=client(true);
 assert.equal(await canManageOrganizationMembershipApplications(c,organizationId),true);
 assert.deepEqual(c.calls,[{name:"can_manage_organization_membership_applications",args:{p_organization_id:organizationId}}]);
 await assert.rejects(canManageOrganizationMembershipApplications(client(false),"bad"),MembershipApplicationAdminError);
});
