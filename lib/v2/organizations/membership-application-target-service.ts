/** Resolves a single shared membership-application link without exposing an organization directory. */
export interface MembershipApplicationTargetRpcClient { rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>; }
export class MembershipApplicationTargetError extends Error { readonly code?:string; constructor(message:string,code?:string){super(message);this.name="MembershipApplicationTargetError";this.code=code;} }
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export interface MembershipApplicationTarget { organizationId:string; organizationName:string; }
export async function getVerifiedMembershipApplicationTarget(client:MembershipApplicationTargetRpcClient,organizationId:string):Promise<MembershipApplicationTarget|null>{
 if(!UUID.test(organizationId))throw new MembershipApplicationTargetError("organizationId must be a valid UUID");
 const result=await client.rpc("get_verified_organization_membership_application_target",{p_organization_id:organizationId});
 if(result.error)throw new MembershipApplicationTargetError(result.error.message,result.error.code);
 if(!Array.isArray(result.data)||result.data.length>1)throw new MembershipApplicationTargetError("The organization target RPC returned an invalid result");
 if(result.data.length===0)return null;
 const item=result.data[0];if(item===null||typeof item!=="object"||Array.isArray(item))throw new MembershipApplicationTargetError("The organization target RPC returned an invalid organization");
 const row=item as Record<string,unknown>;
 if(typeof row.organization_id!=="string"||!UUID.test(row.organization_id)||row.organization_id!==organizationId||typeof row.organization_name!=="string"||row.organization_name.trim().length<2)throw new MembershipApplicationTargetError("The organization target RPC returned an invalid organization");
 return {organizationId:row.organization_id,organizationName:row.organization_name};
}
