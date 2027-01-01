import assert from "node:assert/strict";
import test from "node:test";
import { deleteMyArcherEquipmentItem, listMyArcherEquipment, saveMyArcherEquipmentItem, ArcherEquipmentServiceError, type ArcherEquipmentRpcClient } from "../lib/v2/archer/equipment-service";
const id = "52000000-0000-4000-8000-000000000021";
function client(data: unknown = id, error: {message:string;code?:string}|null = null) {
 const calls: Array<{name:string;args?:Record<string,unknown>}> = [];
 const rpcClient: ArcherEquipmentRpcClient = {rpc:async(name,args)=>{calls.push({name,args});return {data,error};}};
 return {rpcClient,calls};
}
test("lists and validates private equipment returned by the account-scoped RPC",async()=>{
 const c=client([{id,item_type:"bow",label:"Compound",details:{brand:"APA"},created_at:"2026-01-01",updated_at:"2026-01-01"}]);
 const rows=await listMyArcherEquipment(c.rpcClient);
 assert.equal(rows[0].label,"Compound"); assert.equal(c.calls[0].name,"get_my_archer_equipment");
});
test("rejects malformed equipment lists",async()=>{await assert.rejects(listMyArcherEquipment(client([{}]).rpcClient),ArcherEquipmentServiceError);});
test("saves normalized equipment through the owner RPC",async()=>{
 const c=client(id); await saveMyArcherEquipmentItem(c.rpcClient,{itemType:"bow",label:" Compound ",details:{brand:"APA"}});
 assert.deepEqual(c.calls[0],{name:"save_my_archer_equipment_item",args:{p_item_type:"bow",p_label:"Compound",p_details:{brand:"APA"},p_item_id:null}});
});
test("rejects invalid labels and identifiers before calling the RPC",async()=>{
 const c=client(); await assert.rejects(saveMyArcherEquipmentItem(c.rpcClient,{itemType:"bow",label:" ",details:{}}),ArcherEquipmentServiceError);
 await assert.rejects(deleteMyArcherEquipmentItem(c.rpcClient,"bad-id"),ArcherEquipmentServiceError); assert.equal(c.calls.length,0);
});
test("surfaces database authorization errors",async()=>{
 const c=client(null,{message:"Equipment item not found",code:"42501"});
 await assert.rejects(deleteMyArcherEquipmentItem(c.rpcClient,id),(e:unknown)=>e instanceof ArcherEquipmentServiceError&&e.code==="42501");
});
