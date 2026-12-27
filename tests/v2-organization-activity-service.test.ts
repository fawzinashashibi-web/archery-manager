import assert from "node:assert/strict";
import test from "node:test";
import {
  cancelOrganizationActivity,
  createOrganizationActivity,
  listOrganizationActivities,
  updateOrganizationActivity,\n  toOrganizationDateTimeLocalInput,
  OrganizationActivityServiceError,
  type OrganizationActivityRpcClient,
} from "../lib/v2/organizations/activity-service";
const organizationId = "52000000-0000-4000-8000-000000000041";
const activityId = "52000000-0000-4000-8000-000000000042";
function fakeClient(data: unknown = activityId, error: {message:string;code?:string}|null = null) {
  const calls: Array<{name:string;args?:Record<string,unknown>}> = [];
  const rpcClient: OrganizationActivityRpcClient = {
    rpc: async (name,args) => { calls.push({name,args}); return {data,error}; },
  };
  return {rpcClient,calls};
}
test("lists and parses the shared Organization calendar", async () => {
  const c=fakeClient([{
    activity_id:activityId,activity_type:"competition",title:"Concours de printemps",
    description:"Concours club",location:"Terrain extérieur",starts_at:"2027-04-10T09:00:00",
    ends_at:"2027-04-10T16:00:00",time_zone:"Europe/Paris",status:"scheduled",
  }]);
  const rows=await listOrganizationActivities(c.rpcClient,organizationId);
  assert.equal(rows[0].activityType,"competition");
  assert.equal(c.calls[0].name,"get_organization_activities");
});
test("rejects malformed activity payloads",async()=>{
  await assert.rejects(listOrganizationActivities(fakeClient([{}]).rpcClient,organizationId),OrganizationActivityServiceError);
});
test("creates a normalized shared activity through the scoped RPC",async()=>{
  const c=fakeClient(activityId);
  await createOrganizationActivity(c.rpcClient,{
    organizationId,activityType:"organization_training",title:" Entraînement collectif ",
    description:" Séance du samedi ",location:" Terrain ",startsAt:"2027-04-10T09:00",endsAt:"2027-04-10T12:00",
  });
  assert.deepEqual(c.calls[0],{name:"create_organization_activity",args:{
    p_organization_id:organizationId,p_activity_type:"organization_training",p_title:"Entraînement collectif",
    p_description:"Séance du samedi",p_location:"Terrain",p_starts_at:"2027-04-10T09:00",p_ends_at:"2027-04-10T12:00",
  }});
});
test("rejects invalid date ranges, IDs and labels before the RPC",async()=>{
  const c=fakeClient();
  await assert.rejects(createOrganizationActivity(c.rpcClient,{
    organizationId,activityType:"event",title:"Meeting",startsAt:"2027-02-30T09:00",endsAt:"2027-04-10T10:00",
  }),OrganizationActivityServiceError);
  await assert.rejects(createOrganizationActivity(c.rpcClient,{
    organizationId,activityType:"event",title:"Meeting",startsAt:"2027-04-10T11:00",endsAt:"2027-04-10T10:00",
  }),OrganizationActivityServiceError);
  await assert.rejects(listOrganizationActivities(c.rpcClient,"bad-id"),OrganizationActivityServiceError);
  assert.equal(c.calls.length,0);
});
test("cancels a scheduled activity with a mandatory reason",async()=>{
  const c=fakeClient(null);
  await cancelOrganizationActivity(c.rpcClient,{organizationId,activityId,reason:"Météo défavorable"});
  assert.deepEqual(c.calls[0],{name:"cancel_organization_activity",args:{
    p_organization_id:organizationId,p_activity_id:activityId,p_reason:"Météo défavorable",
  }});
  await assert.rejects(cancelOrganizationActivity(c.rpcClient,{organizationId,activityId,reason:" "}),OrganizationActivityServiceError);
});
test("surfaces database authorization errors",async()=>{
  const c=fakeClient(null,{message:"Not authorized",code:"42501"});
  await assert.rejects(createOrganizationActivity(c.rpcClient,{
    organizationId,activityType:"event",title:"Meeting",startsAt:"2027-04-10T09:00",endsAt:"2027-04-10T10:00",
  }),(error:unknown)=>error instanceof OrganizationActivityServiceError&&error.code==="42501");
});

test("updates a scheduled activity through the presidentially scoped RPC",async()=>{
 const c=fakeClient(null);
 await updateOrganizationActivity(c.rpcClient,{organizationId,activityId,activityType:"event",title:"  Rencontre  ",description:"  Échange  ",location:" Salle ",startsAt:"2027-04-10T09:00",endsAt:"2027-04-10T11:00"});
 assert.deepEqual(c.calls[0],{name:"update_organization_activity",args:{p_organization_id:organizationId,p_activity_id:activityId,p_activity_type:"event",p_title:"Rencontre",p_description:"Échange",p_location:"Salle",p_starts_at:"2027-04-10T09:00",p_ends_at:"2027-04-10T11:00"}});
});
test("rejects invalid activity updates before calling the RPC",async()=>{
 const c=fakeClient();
 await assert.rejects(updateOrganizationActivity(c.rpcClient,{organizationId,activityId,activityType:"event",title:"x",startsAt:"2027-04-10T09:00",endsAt:"2027-04-10T11:00"}),OrganizationActivityServiceError);
 assert.equal(c.calls.length,0);
});

test("formats database timestamps for editable local date-time controls", () => {
  assert.equal(toOrganizationDateTimeLocalInput("2027-04-10 09:30:00"), "2027-04-10T09:30");
  assert.equal(toOrganizationDateTimeLocalInput("2027-04-10T09:30:00"), "2027-04-10T09:30");
  assert.equal(toOrganizationDateTimeLocalInput("2027-04-10T09:30:00+02:00"), "2027-04-10T09:30");
  assert.equal(toOrganizationDateTimeLocalInput("invalid"), "");
});
