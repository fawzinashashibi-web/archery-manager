export interface MembershipApplicationHistoryRpcClient {
 rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>;
}
export class MembershipApplicationHistoryError extends Error {
 readonly code?:string;
 constructor(message:string,code?:string){super(message);this.name="MembershipApplicationHistoryError";this.code=code;}
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type MembershipApplicationHistoryStatus="submitted"|"admitted"|"approved"|"refused"|"withdrawn";
export interface MembershipApplicationHistoryItem {
 applicationId:string; applicantAccountId:string; applicantEmail:string|null; status:MembershipApplicationHistoryStatus;
 submittedAt:string; decidedAt:string|null; withdrawnAt:string|null; selectedOfferLabel:string|null;
 selectedOfferAmountCents:number|null; selectedOfferCurrency:"EUR"|null; selectedOfferPeriodLabel:string|null;
 decisionOutcome:"approved"|"refused"|null; decidedOn:string|null; competentBody:string|null;
 recordedByAccountId:string|null; recordedByEmail:string|null;
}
function record(v:unknown):v is Record<string,unknown>{return v!==null&&typeof v==="object"&&!Array.isArray(v);}
export async function listOrganizationMembershipApplicationHistory(client:MembershipApplicationHistoryRpcClient,organizationId:string,limit=100):Promise<MembershipApplicationHistoryItem[]>{
 if(!UUID.test(organizationId))throw new MembershipApplicationHistoryError("Invalid organization identifier");
 if(!Number.isInteger(limit)||limit<1||limit>200)throw new MembershipApplicationHistoryError("History limit must be between 1 and 200");
 const r=await client.rpc("get_organization_membership_application_history",{p_organization_id:organizationId,p_limit:limit});
 if(r.error)throw new MembershipApplicationHistoryError(r.error.message,r.error.code);
 if(!Array.isArray(r.data))throw new MembershipApplicationHistoryError("Invalid application history");
 const statuses:MembershipApplicationHistoryStatus[]=["submitted","admitted","approved","refused","withdrawn"];
 return r.data.map((v):MembershipApplicationHistoryItem=>{
  if(!record(v)||typeof v.application_id!=="string"||!UUID.test(v.application_id)||typeof v.applicant_account_id!=="string"||!UUID.test(v.applicant_account_id)||
   !(v.applicant_email===null||typeof v.applicant_email==="string")||typeof v.application_status!=="string"||!statuses.includes(v.application_status as MembershipApplicationHistoryStatus)||
   typeof v.submitted_at!=="string"||!(v.decided_at===null||typeof v.decided_at==="string")||!(v.withdrawn_at===null||typeof v.withdrawn_at==="string")||
   !(v.selected_offer_label===null||typeof v.selected_offer_label==="string")||
   !(v.selected_offer_amount_cents===null||(typeof v.selected_offer_amount_cents==="number"&&Number.isInteger(v.selected_offer_amount_cents)))||
   !(v.selected_offer_currency===null||v.selected_offer_currency==="EUR")||
   !(v.selected_offer_period_label===null||typeof v.selected_offer_period_label==="string")||
   !(v.decision_outcome===null||v.decision_outcome==="approved"||v.decision_outcome==="refused")||
   !(v.decided_on===null||typeof v.decided_on==="string")||!(v.competent_body===null||typeof v.competent_body==="string")||
   !(v.recorded_by_account_id===null||(typeof v.recorded_by_account_id==="string"&&UUID.test(v.recorded_by_account_id)))||
   !(v.recorded_by_email===null||typeof v.recorded_by_email==="string"))throw new MembershipApplicationHistoryError("Invalid application history row");
  return {applicationId:v.application_id,applicantAccountId:v.applicant_account_id,applicantEmail:v.applicant_email,
   status:v.application_status as MembershipApplicationHistoryStatus,submittedAt:v.submitted_at,decidedAt:v.decided_at,withdrawnAt:v.withdrawn_at,
   selectedOfferLabel:v.selected_offer_label,selectedOfferAmountCents:v.selected_offer_amount_cents,selectedOfferCurrency:v.selected_offer_currency,
   selectedOfferPeriodLabel:v.selected_offer_period_label,decisionOutcome:v.decision_outcome,decidedOn:v.decided_on,competentBody:v.competent_body,
   recordedByAccountId:v.recorded_by_account_id,recordedByEmail:v.recorded_by_email};
 });
}
