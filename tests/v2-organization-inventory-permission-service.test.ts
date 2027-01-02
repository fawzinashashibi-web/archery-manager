import assert from "node:assert/strict";
import test from "node:test";
import {
  getOrganizationInventoryPermissionSettings,
  revokeOrganizationInventoryResponsibilityPermission,
  setOrganizationInventoryResponsibilityPermission,
  InventoryPermissionError,
} from "../lib/v2/organizations/organization-inventory-permission-service";

const organizationId="52000000-0000-4000-8000-000000000001";
const responsibilityId="52000000-0000-4000-8000-000000000002";
type Response={data:unknown;error:{message:string;code?:string}|null};
function client(response:Response){const calls:Array<{name:string;args?:Record<string,unknown>}>=[];return{calls,rpc:async(name:string,args?:Record<string,unknown>)=>{calls.push({name,args});return response;}};}
const settings={can_manage:true,responsibilities:[{id:responsibilityId,title:"Responsable matériel archerie",description:null,is_custom:false,status:"active",permissions:[{category:"archery_equipment",level:"read_edit"}]}]};

test("reads responsibility-scoped inventory permissions",async()=>{const rpc=client({data:settings,error:null});const result=await getOrganizationInventoryPermissionSettings(rpc,organizationId);assert.deepEqual(result,{canManage:true,responsibilities:[{id:responsibilityId,title:"Responsable matériel archerie",description:null,isCustom:false,status:"active",permissions:[{category:"archery_equipment",level:"read_edit"}]}]});assert.deepEqual(rpc.calls,[{name:"get_organization_inventory_permission_settings",args:{p_organization_id:organizationId}}]);});
test("rejects malformed identifiers and malformed permission payloads",async()=>{const rpc=client({data:settings,error:null});await assert.rejects(getOrganizationInventoryPermissionSettings(rpc,"invalid"),InventoryPermissionError);assert.equal(rpc.calls.length,0);const malformed=client({data:{...settings,responsibilities:[{...settings.responsibilities[0],permissions:[{category:"unknown",level:"edit"}]}]},error:null});await assert.rejects(getOrganizationInventoryPermissionSettings(malformed,organizationId),/permission d’inventaire invalide/i);});
test("preserves authorization errors from permission settings RPC",async()=>{const rpc=client({data:null,error:{message:"Inventory permission settings access denied",code:"42501"}});await assert.rejects(getOrganizationInventoryPermissionSettings(rpc,organizationId),(e:unknown)=>e instanceof InventoryPermissionError&&e.code==="42501");});
test("grants a permission to a functional responsibility, not an account",async()=>{const rpc=client({data:true,error:null});await setOrganizationInventoryResponsibilityPermission(rpc,{organizationId,responsibilityId,category:"archery_equipment",level:"read_edit"});assert.deepEqual(rpc.calls,[{name:"set_organization_inventory_responsibility_permission",args:{p_organization_id:organizationId,p_responsibility_id:responsibilityId,p_inventory_category:"archery_equipment",p_permission_level:"read_edit"}}]);});
test("revokes a category permission using the scoped responsibility identifier",async()=>{const rpc=client({data:true,error:null});await revokeOrganizationInventoryResponsibilityPermission(rpc,{organizationId,responsibilityId,category:"targets_supports"});assert.deepEqual(rpc.calls,[{name:"revoke_organization_inventory_responsibility_permission",args:{p_organization_id:organizationId,p_responsibility_id:responsibilityId,p_inventory_category:"targets_supports"}}]);});
test("rejects invalid grant identifiers before calling Supabase",async()=>{const rpc=client({data:true,error:null});await assert.rejects(setOrganizationInventoryResponsibilityPermission(rpc,{organizationId:"bad",responsibilityId,category:"archery_equipment",level:"edit"}),InventoryPermissionError);assert.equal(rpc.calls.length,0);});
test("rejects invalid permission levels before calling Supabase",async()=>{const rpc=client({data:true,error:null});await assert.rejects(setOrganizationInventoryResponsibilityPermission(rpc,{organizationId,responsibilityId,category:"archery_equipment",level:"admin" as never}),InventoryPermissionError);assert.equal(rpc.calls.length,0);});
test("rejects invalid revocation categories before calling Supabase",async()=>{const rpc=client({data:true,error:null});await assert.rejects(revokeOrganizationInventoryResponsibilityPermission(rpc,{organizationId,responsibilityId,category:"unknown" as never}),/Catégorie d’inventaire invalide/);assert.equal(rpc.calls.length,0);});
test("reports a permission revocation that changed no row",async()=>{const rpc=client({data:false,error:null});await assert.rejects(revokeOrganizationInventoryResponsibilityPermission(rpc,{organizationId,responsibilityId,category:"targets_supports"}),/Aucune permission active/);});
