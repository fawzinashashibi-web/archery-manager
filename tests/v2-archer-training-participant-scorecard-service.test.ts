import assert from "node:assert/strict";
import test from "node:test";
import {listMyArcherTrainingParticipantScorecards,validateMyArcherTrainingParticipantScorecardTargetCount,saveMyArcherTrainingParticipantScorecardEquipment,ArcherTrainingParticipantScorecardServiceError,type ArcherTrainingParticipantScorecardRpcClient} from "../lib/v2/archer/training-participant-scorecard-service";
const sessionId="52000000-0000-4000-8000-000000000051",sheetId="52000000-0000-4000-8000-000000000052",participantId="52000000-0000-4000-8000-000000000053",courseId="52000000-0000-4000-8000-000000000054";
function client(data:unknown,error:{message:string;code?:string}|null=null){const calls:Array<{name:string;args?:Record<string,unknown>}>=[];
 const rpcClient:ArcherTrainingParticipantScorecardRpcClient={rpc:async(name,args)=>{calls.push({name,args});return{data,error};}};return{rpcClient,calls};}
test("lists automatically generated participant score sheets by course",async()=>{
 const c=client([{id:sheetId,session_id:sessionId,participant_id:participantId,participant_first_name:"Alex",participant_last_name:"Visiteur",participant_is_visitor:true,course_id:courseId,course_name:"Parcours matin",course_order:1,status:"in_progress",validated_target_count:null,target_count_validated_at:null,bow_type:null,sight_used:null,equipment_confirmed_at:null,created_at:"2026-12-27T10:00:00Z",updated_at:"2026-12-27T10:00:00Z"}]);
 const rows=await listMyArcherTrainingParticipantScorecards(c.rpcClient,sessionId);
 assert.equal(rows[0].participant_is_visitor,true);assert.equal(rows[0].course_name,"Parcours matin");
 assert.deepEqual(c.calls[0],{name:"get_my_archer_training_participant_scorecards",args:{p_session_id:sessionId}});
});
test("rejects malformed score sheets and invalid session IDs",async()=>{
 await assert.rejects(listMyArcherTrainingParticipantScorecards(client([{}]).rpcClient,sessionId),ArcherTrainingParticipantScorecardServiceError);
 await assert.rejects(listMyArcherTrainingParticipantScorecards(client([]).rpcClient,"bad"),ArcherTrainingParticipantScorecardServiceError);
});
test("surfaces score sheet authorization failures",async()=>{
 const c=client(null,{message:"Not authorized",code:"42501"});
 await assert.rejects(listMyArcherTrainingParticipantScorecards(c.rpcClient,sessionId),e=>e instanceof ArcherTrainingParticipantScorecardServiceError&&e.code==="42501");
});

test("validates an individual final target count through the scorecard-scoped RPC",async()=>{
 const c=client({scorecard_id:sheetId,validated_target_count:7,target_count_validated_at:"2026-12-27T12:00:00Z"});
 const result=await validateMyArcherTrainingParticipantScorecardTargetCount(c.rpcClient,{scorecardId:sheetId,targetCount:7});
 assert.equal(result.targetCount,7);
 assert.deepEqual(c.calls[0],{name:"validate_my_archer_training_participant_scorecard_target_count",args:{p_scorecard_id:sheetId,p_target_count:7}});
});
test("rejects invalid individual target counts before RPC",async()=>{
 const c=client({});
 await assert.rejects(validateMyArcherTrainingParticipantScorecardTargetCount(c.rpcClient,{scorecardId:sheetId,targetCount:0}),ArcherTrainingParticipantScorecardServiceError);
 assert.equal(c.calls.length,0);
});

test("saves optional bow and sight characteristics as a scorecard snapshot",async()=>{
 const c=client("2026-12-28T12:00:00Z");
 const confirmedAt=await saveMyArcherTrainingParticipantScorecardEquipment(c.rpcClient,{scorecardId:sheetId,bowType:"compound",sightUsed:true});
 assert.equal(confirmedAt,"2026-12-28T12:00:00Z");
 assert.deepEqual(c.calls[0],{name:"set_my_archer_training_participant_scorecard_equipment",args:{p_scorecard_id:sheetId,p_bow_type:"compound",p_sight_used:true}});
});
test("allows an intentionally blank equipment confirmation",async()=>{
 const c=client("2026-12-28T12:00:00Z");
 await saveMyArcherTrainingParticipantScorecardEquipment(c.rpcClient,{scorecardId:sheetId,bowType:null,sightUsed:null});
 assert.deepEqual(c.calls[0].args,{p_scorecard_id:sheetId,p_bow_type:null,p_sight_used:null});
});
test("rejects unsupported equipment values before RPC",async()=>{
 const c=client(undefined);
 await assert.rejects(saveMyArcherTrainingParticipantScorecardEquipment(c.rpcClient,{scorecardId:sheetId,bowType:"crossbow" as never,sightUsed:false}),ArcherTrainingParticipantScorecardServiceError);
 assert.equal(c.calls.length,0);
});
