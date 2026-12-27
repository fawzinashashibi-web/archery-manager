import assert from "node:assert/strict";
import test from "node:test";
import {addMyArcherTrainingParticipantByEmail,addMyArcherTrainingVisitor,listMyArcherTrainingParticipants,removeMyArcherTrainingParticipant,updateMyArcherTrainingParticipantStatus,ArcherTrainingParticipantServiceError,type ArcherTrainingParticipantRpcClient} from "../lib/v2/archer/training-participant-service";
const sessionId="52000000-0000-4000-8000-000000000051",participantId="52000000-0000-4000-8000-000000000052";
function client(data:unknown=participantId,error:{message:string;code?:string}|null=null){const calls:Array<{name:string;args?:Record<string,unknown>}>=[];
 const rpcClient:ArcherTrainingParticipantRpcClient={rpc:async(name,args)=>{calls.push({name,args});return{data,error};}};return{rpcClient,calls};}
test("lists and validates a private training participant roster",async()=>{
 const c=client([{id:participantId,session_id:sessionId,archer_account_id:null,first_name:"Alex",last_name:"Visiteur",is_visitor:true,status:"present",created_at:"2026-12-27T10:00:00Z",updated_at:"2026-12-27T10:00:00Z"}]);
 const rows=await listMyArcherTrainingParticipants(c.rpcClient,sessionId);assert.equal(rows[0].is_visitor,true);
 assert.equal(c.calls[0].name,"get_my_archer_training_participants");
});
test("rejects malformed roster rows and inconsistent Archer/visitor identity",async()=>{
 await assert.rejects(listMyArcherTrainingParticipants(client([{}]).rpcClient,sessionId),ArcherTrainingParticipantServiceError);
 await assert.rejects(listMyArcherTrainingParticipants(client([{id:participantId,session_id:sessionId,archer_account_id:participantId,first_name:"Alex",last_name:"Test",is_visitor:true,status:"present",created_at:"x",updated_at:"x"}]).rpcClient,sessionId),ArcherTrainingParticipantServiceError);
});
test("adds an existing Archer account using a normalized email address",async()=>{
 const c=client(participantId);await addMyArcherTrainingParticipantByEmail(c.rpcClient,{sessionId,email:" ARCHER@example.fr "});
 assert.deepEqual(c.calls[0],{name:"add_my_archer_training_participant_by_email",args:{p_session_id:sessionId,p_email:"archer@example.fr"}});
});
test("adds a temporary visitor without creating an Archer account",async()=>{
 const c=client(participantId);await addMyArcherTrainingVisitor(c.rpcClient,{sessionId,firstName:" Alex ",lastName:" Visiteur "});
 assert.deepEqual(c.calls[0],{name:"add_my_archer_training_visitor",args:{p_session_id:sessionId,p_first_name:"Alex",p_last_name:"Visiteur"}});
});
test("rejects invalid identifiers and input before RPC",async()=>{
 const c=client();await assert.rejects(addMyArcherTrainingParticipantByEmail(c.rpcClient,{sessionId,email:"bad"}),ArcherTrainingParticipantServiceError);
 await assert.rejects(addMyArcherTrainingVisitor(c.rpcClient,{sessionId:"bad",firstName:"A",lastName:"B"}),ArcherTrainingParticipantServiceError);
 await assert.rejects(removeMyArcherTrainingParticipant(c.rpcClient,"bad"),ArcherTrainingParticipantServiceError);assert.equal(c.calls.length,0);
});
test("surfaces database authorization and duplicate errors",async()=>{
 const c=client(null,{message:"Not authorized",code:"42501"});
 await assert.rejects(addMyArcherTrainingVisitor(c.rpcClient,{sessionId,firstName:"A",lastName:"B"}),e=>e instanceof ArcherTrainingParticipantServiceError&&e.code==="42501");
});

test("updates a participant status through the owner-scoped RPC",async()=>{
 const c=client();await updateMyArcherTrainingParticipantStatus(c.rpcClient,{participantId,status:"completed"});
 assert.deepEqual(c.calls[0],{name:"update_my_archer_training_participant_status",args:{p_participant_id:participantId,p_status:"completed"}});
});
test("rejects an invalid participant status before RPC",async()=>{
 const c=client();await assert.rejects(updateMyArcherTrainingParticipantStatus(c.rpcClient,{participantId,status:"unknown" as never}),ArcherTrainingParticipantServiceError);
 assert.equal(c.calls.length,0);
});
