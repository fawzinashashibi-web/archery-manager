import assert from "node:assert/strict";
import test from "node:test";
import {getVerifiedMembershipApplicationTarget,MembershipApplicationTargetError,type MembershipApplicationTargetRpcClient} from "../lib/v2/organizations/membership-application-target-service";
const org="52000000-0000-4000-8000-000000000001";
function client(data:unknown,error:{message:string;code?:string}|null=null):MembershipApplicationTargetRpcClient&{calls:Array<{name:string;args?:Record<string,unknown>}>}{
 const calls:Array<{name:string;args?:Record<string,unknown>}>=[];return {calls,rpc:async(name,args)=>{calls.push({name,args});return {data,error};}};
}
test("resolves one verified organization from its exact shared identifier",async()=>{
 const c=client([{organization_id:org,organization_name:"Club des Archers"}]);
 assert.deepEqual(await getVerifiedMembershipApplicationTarget(c,org),{organizationId:org,organizationName:"Club des Archers"});
 assert.deepEqual(c.calls,[{name:"get_verified_organization_membership_application_target",args:{p_organization_id:org}}]);
});
test("returns null when the shared identifier is not a verified organization",async()=>{
 assert.equal(await getVerifiedMembershipApplicationTarget(client([]),org),null);
});
test("rejects malformed identifiers before calling the database",async()=>{
 const c=client([]);await assert.rejects(getVerifiedMembershipApplicationTarget(c,"bad"),MembershipApplicationTargetError);assert.equal(c.calls.length,0);
});
test("rejects malformed or mismatched database responses",async()=>{
 await assert.rejects(getVerifiedMembershipApplicationTarget(client([{organization_id:org,organization_name:" " }]),org),/invalid organization/);
 await assert.rejects(getVerifiedMembershipApplicationTarget(client([{organization_id:"52000000-0000-4000-8000-000000000002",organization_name:"Club"}]),org),/invalid organization/);
});
test("preserves authorization errors from the database",async()=>{
 await assert.rejects(getVerifiedMembershipApplicationTarget(client(null,{message:"An active personal account is required",code:"42501"}),org),(e:unknown)=>e instanceof MembershipApplicationTargetError&&e.code==="42501");
});
