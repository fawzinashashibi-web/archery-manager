import assert from "node:assert/strict";
import test from "node:test";
import {listMyArcherTrainingParticipantArrows,saveMyArcherTrainingParticipantArrow,ArcherTrainingParticipantArrowServiceError,type ArcherTrainingParticipantArrowRpcClient} from "../lib/v2/archer/training-participant-arrow-service";
const scorecardId="52000000-0000-4000-8000-000000000051",arrowId="52000000-0000-4000-8000-000000000052",targetId="52000000-0000-4000-8000-000000000053",zoneId="52000000-0000-4000-8000-000000000054";
function client(data:unknown=arrowId,error:{message:string;code?:string}|null=null){const calls:Array<{name:string;args?:Record<string,unknown>}>=[];
 const rpcClient:ArcherTrainingParticipantArrowRpcClient={rpc:async(name,args)=>{calls.push({name,args});return{data,error};}};return{rpcClient,calls};}
test("lists participant-specific arrow impacts",async()=>{
 const c=client([{id:arrowId,target_number:2,target_id:targetId,target_component_id:null,target_position_id:null,shot_number:1,result:"hit",hit_zone_id:zoneId,zone_code:"KILL",is_spot:false,created_at:"2026-12-27T10:00:00Z",updated_at:"2026-12-27T10:00:00Z"}]);
 const rows=await listMyArcherTrainingParticipantArrows(c.rpcClient,scorecardId);assert.equal(rows[0].zone_code,"KILL");
 assert.equal(c.calls[0].name,"get_my_archer_training_participant_scorecard_shots");
});
test("saves a participant impact against immutable identifiers",async()=>{
 const c=client(arrowId);await saveMyArcherTrainingParticipantArrow(c.rpcClient,{scorecardId,targetNumber:2,targetId,shotNumber:1,result:"hit",hitZoneId:zoneId,zoneCode:"KILL"});
 assert.deepEqual(c.calls[0],{name:"save_my_archer_training_participant_arrow",args:{p_scorecard_id:scorecardId,p_target_number:2,p_target_id:targetId,p_target_component_id:null,p_target_position_id:null,p_shot_number:1,p_result:"hit",p_hit_zone_id:zoneId,p_zone_code:"KILL",p_is_spot:false}});
});
test("rejects malformed marks and invalid identifiers before RPC",async()=>{
 const c=client();await assert.rejects(saveMyArcherTrainingParticipantArrow(c.rpcClient,{scorecardId,targetNumber:1,targetId,shotNumber:1,result:"hit",zoneCode:"KILL"}),ArcherTrainingParticipantArrowServiceError);
 await assert.rejects(saveMyArcherTrainingParticipantArrow(c.rpcClient,{scorecardId,targetNumber:1,targetId,shotNumber:1,result:"miss",zoneCode:"KILL"}),ArcherTrainingParticipantArrowServiceError);
 await assert.rejects(listMyArcherTrainingParticipantArrows(c.rpcClient,"bad"),ArcherTrainingParticipantArrowServiceError);assert.equal(c.calls.length,0);
});
