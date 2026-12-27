import assert from "node:assert/strict";
import test from "node:test";
import {createDefaultStatutoryBoardComposition} from "../lib/v2/organizations/statutory-board";
import {getStatutoryBoardComposition,getStatutoryBoardCompositionHistory,saveStatutoryBoardComposition,StatutoryBoardServiceError} from "../lib/v2/organizations/statutory-board-service";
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

test("statutory history service validates and maps bounded version records",async()=>{
 const rpc=client([{version:3,changed_at:"2026-12-25T10:00:00.000Z",office_count:6},{version:2,changed_at:"2026-12-24T10:00:00.000Z",office_count:5}]);
 const history=await getStatutoryBoardCompositionHistory(rpc,organizationId);
 assert.deepEqual(history,[{version:3,changedAt:"2026-12-25T10:00:00.000Z",officeCount:6},{version:2,changedAt:"2026-12-24T10:00:00.000Z",officeCount:5}]);
});
test("statutory history service rejects malformed history entries",async()=>{
 await assert.rejects(getStatutoryBoardCompositionHistory(client([{version:0,changed_at:"invalid",office_count:90}]),organizationId),/Entrée d’historique invalide/);
});
test("statutory history service rejects malformed organization identifiers",async()=>{
 await assert.rejects(getStatutoryBoardCompositionHistory(client([]),"invalid"),/Identifiant d’Organisation invalide/);
});
