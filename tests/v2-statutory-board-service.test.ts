import assert from "node:assert/strict";
import test from "node:test";
import {createDefaultStatutoryBoardComposition} from "../lib/v2/organizations/statutory-board";
import {getStatutoryBoardComposition,saveStatutoryBoardComposition,StatutoryBoardServiceError} from "../lib/v2/organizations/statutory-board-service";
const organizationId="62800000-0000-4000-8000-000000000001";
function client(data:unknown,error:{message:string;code?:string}|null=null){return{rpc:async()=>({data,error})};}
test("statutory board service loads composition and active members",async()=>{const rpc=client({organization_id:organizationId,display_name:"Club test",version:2,composition:createDefaultStatutoryBoardComposition(),eligible_members:[]});const d=await getStatutoryBoardComposition(rpc,organizationId);assert.equal(d.version,2);assert.equal(d.composition.offices.length,6);});
test("statutory board service rejects malformed RPC payloads",async()=>{await assert.rejects(getStatutoryBoardComposition(client({}),organizationId),StatutoryBoardServiceError);});
test("statutory board service saves with optimistic version",async()=>{const composition=createDefaultStatutoryBoardComposition();const d=await saveStatutoryBoardComposition(client(3),{organizationId,composition,expectedVersion:2});assert.equal(d,3);});
test("statutory board service rejects invalid composition before RPC",async()=>{await assert.rejects(saveStatutoryBoardComposition(client(3),{organizationId,composition:{schemaVersion:1,offices:[]} as never,expectedVersion:0}),StatutoryBoardServiceError);});
test("statutory board service preserves database concurrency errors",async()=>{await assert.rejects(saveStatutoryBoardComposition(client(null,{message:"reload",code:"40001"}),{organizationId,composition:createDefaultStatutoryBoardComposition(),expectedVersion:0}),(error:unknown)=>error instanceof StatutoryBoardServiceError&&error.code==="40001");});

test("statutory member choices expose account identifiers only",async()=>{
 const memberId="10000000-0000-4000-8000-000000000009";
 const rpc=client({organization_id:organizationId,display_name:"Club test",version:1,composition:createDefaultStatutoryBoardComposition(),eligible_members:[memberId]});
 const d=await getStatutoryBoardComposition(rpc,organizationId);
 assert.deepEqual(d.eligibleMembers,[{accountId:memberId}]);
});
test("statutory board service rejects malformed eligible member identifiers",async()=>{
 const rpc=client({organization_id:organizationId,display_name:"Club test",version:1,composition:createDefaultStatutoryBoardComposition(),eligible_members:["not-a-uuid"]});
 await assert.rejects(getStatutoryBoardComposition(rpc,organizationId),/Liste des membres actifs invalide/);
});
