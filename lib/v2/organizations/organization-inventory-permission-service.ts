type RpcClient={rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export type InventoryPermissionCategory="archery_equipment"|"workshop_equipment"|"targets_supports";
export type InventoryPermissionLevel="read"|"edit"|"read_edit";
export interface InventoryResponsibilityPermission{category:InventoryPermissionCategory;level:InventoryPermissionLevel}
export interface InventoryFunctionalResponsibility{id:string;title:string;description:string|null;isCustom:boolean;status:"active"|"inactive";permissions:InventoryResponsibilityPermission[]}
export interface InventoryPermissionSettings{canManage:boolean;responsibilities:InventoryFunctionalResponsibility[]}
export class InventoryPermissionError extends Error{readonly code?:string;constructor(message:string,code?:string){super(message);this.name="InventoryPermissionError";this.code=code}}
const record=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const CATEGORIES:readonly string[]=["archery_equipment","workshop_equipment","targets_supports"];
const LEVELS:readonly string[]=["read","edit","read_edit"];
async function call(c:RpcClient,n:string,a:Record<string,unknown>){const r=await c.rpc(n,a);if(r.error)throw new InventoryPermissionError(r.error.message,r.error.code);return r.data}
export async function getOrganizationInventoryPermissionSettings(c:RpcClient,organizationId:string):Promise<InventoryPermissionSettings>{
 if(!UUID.test(organizationId))throw new InventoryPermissionError("Identifiant d’organisation invalide.");
 const v=await call(c,"get_organization_inventory_permission_settings",{p_organization_id:organizationId});
 if(!record(v)||typeof v.can_manage!=="boolean"||!Array.isArray(v.responsibilities))throw new InventoryPermissionError("Paramètres de permissions invalides.");
 const responsibilities=v.responsibilities.map((r):InventoryFunctionalResponsibility=>{
  if(!record(r)||typeof r.id!=="string"||!UUID.test(r.id)||typeof r.title!=="string"||!(r.description===null||typeof r.description==="string")||typeof r.is_custom!=="boolean"||!["active","inactive"].includes(String(r.status))||!Array.isArray(r.permissions))throw new InventoryPermissionError("Responsabilité fonctionnelle invalide.");
  const permissions=r.permissions.map((p):InventoryResponsibilityPermission=>{
   if(!record(p)||!CATEGORIES.includes(String(p.category))||!LEVELS.includes(String(p.level)))throw new InventoryPermissionError("Permission d’inventaire invalide.");
   return{category:p.category as InventoryPermissionCategory,level:p.level as InventoryPermissionLevel};
  });
  return{id:r.id,title:r.title,description:r.description as string|null,isCustom:r.is_custom,status:r.status as "active"|"inactive",permissions};
 });
 return{canManage:v.can_manage,responsibilities};
}
export async function setOrganizationInventoryResponsibilityPermission(c:RpcClient,i:{organizationId:string;responsibilityId:string;category:InventoryPermissionCategory;level:InventoryPermissionLevel}):Promise<void>{
 if(!UUID.test(i.organizationId)||!UUID.test(i.responsibilityId))throw new InventoryPermissionError("Identifiant invalide.");
 if(!CATEGORIES.includes(i.category)||!LEVELS.includes(i.level))throw new InventoryPermissionError("Permission d’inventaire invalide.");
 if(await call(c,"set_organization_inventory_responsibility_permission",{p_organization_id:i.organizationId,p_responsibility_id:i.responsibilityId,p_inventory_category:i.category,p_permission_level:i.level})!==true)throw new InventoryPermissionError("Attribution de permission non confirmée.");
}
export async function revokeOrganizationInventoryResponsibilityPermission(c:RpcClient,i:{organizationId:string;responsibilityId:string;category:InventoryPermissionCategory}):Promise<void>{
 if(!UUID.test(i.organizationId)||!UUID.test(i.responsibilityId))throw new InventoryPermissionError("Identifiant invalide.");
 if(!CATEGORIES.includes(i.category))throw new InventoryPermissionError("Catégorie d’inventaire invalide.");
 const result=await call(c,"revoke_organization_inventory_responsibility_permission",{p_organization_id:i.organizationId,p_responsibility_id:i.responsibilityId,p_inventory_category:i.category});
 if(result!==true)throw new InventoryPermissionError("Aucune permission active n’a été retirée.");
}
