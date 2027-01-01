type RpcClient={rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
export class FunctionalResponsibilityError extends Error{readonly code?:string;constructor(message:string,code?:string){super(message);this.name="FunctionalResponsibilityError";this.code=code}}
async function call(c:RpcClient,n:string,a:Record<string,unknown>){const r=await c.rpc(n,a);if(r.error)throw new FunctionalResponsibilityError(r.error.message,r.error.code);return r.data}
export interface FunctionalResponsibilityAssignment{id:string;accountId:string;email:string|null;assignedOn:string;endedOn:string|null;endReason:string|null;status:"active"|"ended"}
export interface FunctionalResponsibility{id:string;title:string;description:string|null;isCustom:boolean;status:"active"|"inactive";assignments:FunctionalResponsibilityAssignment[]}
export interface FunctionalResponsibilityMember{accountId:string;email:string|null}
export interface FunctionalResponsibilityManagement{organizationId:string;displayName:string;responsibilities:FunctionalResponsibility[];eligibleMembers:FunctionalResponsibilityMember[]}
export async function getOrganizationFunctionalResponsibilityManagement(c:RpcClient,organizationId:string):Promise<FunctionalResponsibilityManagement>{
 if(!UUID.test(organizationId))throw new FunctionalResponsibilityError("Identifiant d’organisation invalide.");
 const v=await call(c,"get_organization_functional_responsibility_management",{p_organization_id:organizationId});
 if(!record(v)||v.organization_id!==organizationId||typeof v.display_name!=="string"||!Array.isArray(v.responsibilities)||!Array.isArray(v.eligible_members))throw new FunctionalResponsibilityError("Données de responsabilités fonctionnelles invalides.");
 const responsibilities=v.responsibilities.map((r):FunctionalResponsibility=>{
  if(!record(r)||typeof r.id!=="string"||!UUID.test(r.id)||typeof r.title!=="string"||!(r.description===null||typeof r.description==="string")||typeof r.is_custom!=="boolean"||!["active","inactive"].includes(String(r.status))||!Array.isArray(r.assignments))throw new FunctionalResponsibilityError("Responsabilité fonctionnelle invalide.");
  const assignments=r.assignments.map((a):FunctionalResponsibilityAssignment=>{
   if(!record(a)||typeof a.assignment_id!=="string"||!UUID.test(a.assignment_id)||typeof a.account_id!=="string"||!UUID.test(a.account_id)||!(a.email===null||typeof a.email==="string")||typeof a.assigned_on!=="string"||!(a.ended_on===null||typeof a.ended_on==="string")||!(a.end_reason===null||typeof a.end_reason==="string")||!["active","ended"].includes(String(a.status))||(a.status==="active"&&(a.ended_on!==null||a.end_reason!==null))||(a.status==="ended"&&(typeof a.ended_on!=="string"||typeof a.end_reason!=="string")))throw new FunctionalResponsibilityError("Historique d’attribution invalide.");
   return{id:a.assignment_id,accountId:a.account_id,email:a.email,assignedOn:a.assigned_on,endedOn:a.ended_on,endReason:a.end_reason,status:a.status as "active"|"ended"};
  });
  return{id:r.id,title:r.title,description:r.description as string|null,isCustom:r.is_custom,status:r.status as "active"|"inactive",assignments};
 });
 const eligibleMembers=v.eligible_members.map((m):FunctionalResponsibilityMember=>{if(!record(m)||typeof m.account_id!=="string"||!UUID.test(m.account_id)||!(m.email===null||typeof m.email==="string"))throw new FunctionalResponsibilityError("Liste des membres actifs invalide.");return{accountId:m.account_id,email:m.email};});
 return{organizationId,displayName:v.display_name,responsibilities,eligibleMembers};
}
export async function createOrganizationFunctionalResponsibility(c:RpcClient,i:{organizationId:string;title:string;description?:string}):Promise<string>{
 if(!UUID.test(i.organizationId))throw new FunctionalResponsibilityError("Identifiant d’organisation invalide.");const title=i.title.trim(),description=i.description?.trim()??"";
 if(title.length<2||title.length>120||description.length>2000)throw new FunctionalResponsibilityError("Intitulé ou description invalide.");
 const id=await call(c,"create_organization_functional_responsibility",{p_organization_id:i.organizationId,p_title:title,p_description:description||null});
 if(typeof id!=="string"||!UUID.test(id))throw new FunctionalResponsibilityError("Création non confirmée.");return id;
}
export async function assignOrganizationFunctionalResponsibility(c:RpcClient,i:{organizationId:string;responsibilityId:string;accountId:string}):Promise<string>{
 if(!UUID.test(i.organizationId)||!UUID.test(i.responsibilityId)||!UUID.test(i.accountId))throw new FunctionalResponsibilityError("Identifiant invalide.");
 const id=await call(c,"assign_organization_functional_responsibility",{p_organization_id:i.organizationId,p_responsibility_id:i.responsibilityId,p_account_id:i.accountId});
 if(typeof id!=="string"||!UUID.test(id))throw new FunctionalResponsibilityError("Attribution non confirmée.");return id;
}
export async function endOrganizationFunctionalResponsibility(c:RpcClient,i:{organizationId:string;assignmentId:string;reason:string}):Promise<void>{
 if(!UUID.test(i.organizationId)||!UUID.test(i.assignmentId))throw new FunctionalResponsibilityError("Identifiant invalide.");const reason=i.reason.trim();if(reason.length<3||reason.length>500)throw new FunctionalResponsibilityError("Le motif doit comporter de 3 à 500 caractères.");
 if(await call(c,"end_organization_functional_responsibility",{p_organization_id:i.organizationId,p_assignment_id:i.assignmentId,p_reason:reason})!==true)throw new FunctionalResponsibilityError("Fin d’attribution non confirmée.");
}
