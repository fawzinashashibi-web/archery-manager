import assert from "node:assert/strict";
import test from "node:test";
import {
 deleteMyArcherTrainingScorecardShot,deleteMyArcherTrainingSession,listMyArcherTrainingScorecard,listMyArcherTrainingSessions,saveMyArcherTrainingArrow,saveMyArcherTrainingResult,saveMyArcherTrainingScorecardShot,saveMyArcherTrainingSession,setMyArcherTrainingMode,
 ArcherTrainingSessionServiceError,type ArcherTrainingSessionRpcClient,
} from "../lib/v2/archer/training-service";
const id="52000000-0000-4000-8000-000000000051";
function client(data:unknown=id,error:{message:string;code?:string}|null=null){
 const calls:Array<{name:string;args?:Record<string,unknown>}>=[];
 const rpcClient:ArcherTrainingSessionRpcClient={rpc:async(name,args)=>{calls.push({name,args});return{data,error};}};
 return{rpcClient,calls};
}
test("lists and parses the account's private training sessions",async()=>{
 const c=client([{id,training_date:"2026-12-20",planned_start_at:"2026-12-20T09:00:00",planned_end_at:"2026-12-20T12:00:00",actual_end_at:null,title:"Séance parcours",location:"Terrain",duration_minutes:90,notes:"Régularité",training_mode:"individual",score_total:null,spot_count:null,targets_shot:null,arrows_shot:null,created_at:"2026-12-20T10:00:00Z",updated_at:"2026-12-20T10:00:00Z"}]);
 const rows=await listMyArcherTrainingSessions(c.rpcClient);
 assert.equal(rows[0].title,"Séance parcours");assert.equal(c.calls[0].name,"get_my_archer_training_sessions");
});
test("rejects malformed training session payloads",async()=>{
 await assert.rejects(listMyArcherTrainingSessions(client([{}]).rpcClient),ArcherTrainingSessionServiceError);
});
test("creates a normalized personal session",async()=>{
 const c=client(id);
 await saveMyArcherTrainingSession(c.rpcClient,{trainingDate:"2026-12-20",startsAt:"2026-12-20T09:00",endsAt:"2026-12-20T12:00",title:" Séance parcours ",location:" Terrain ",durationMinutes:90,notes:" Travail de régularité "});
 assert.deepEqual(c.calls[0],{name:"save_my_archer_training_session_with_schedule",args:{
  p_training_date:"2026-12-20",p_title:"Séance parcours",p_location:"Terrain",p_duration_minutes:90,p_notes:"Travail de régularité",p_session_id:null,p_starts_at:"2026-12-20T09:00",p_ends_at:"2026-12-20T12:00",
 }});
});
test("updates only with a valid session identifier",async()=>{
 const c=client(id);
 await saveMyArcherTrainingSession(c.rpcClient,{sessionId:id,trainingDate:"2026-12-21",startsAt:"2026-12-21T09:00",title:"Séance corrigée"});
 assert.equal(c.calls[0].args?.p_session_id,id);
});
test("rejects invalid dates, duration, labels and IDs before RPC",async()=>{
 const c=client();
 await assert.rejects(saveMyArcherTrainingSession(c.rpcClient,{trainingDate:"2026-02-30",startsAt:"2026-02-30T09:00",title:"Séance"}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingSession(c.rpcClient,{trainingDate:"2026-12-20",startsAt:"2026-12-20T10:00",endsAt:"2026-12-20T09:00",title:"Séance"}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingSession(c.rpcClient,{trainingDate:"2026-12-20",startsAt:"2026-12-20T09:00",title:"x",durationMinutes:0}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingSession(c.rpcClient,{sessionId:"bad",trainingDate:"2026-12-20",startsAt:"2026-12-20T09:00",title:"Séance"}),ArcherTrainingSessionServiceError);
 await assert.rejects(deleteMyArcherTrainingSession(c.rpcClient,"bad"),ArcherTrainingSessionServiceError);
 assert.equal(c.calls.length,0);
});
test("surfaces database authorization errors",async()=>{
 const c=client(null,{message:"Not authorized",code:"42501"});
 await assert.rejects(deleteMyArcherTrainingSession(c.rpcClient,id),(e:unknown)=>e instanceof ArcherTrainingSessionServiceError&&e.code==="42501");
});

test("saves a private score summary",async()=>{
 const c=client(null);
 await saveMyArcherTrainingResult(c.rpcClient,{sessionId:id,scoreTotal:428,spotCount:12,targetsShot:20,arrowsShot:60});
 assert.deepEqual(c.calls[0],{name:"save_my_archer_training_result",args:{
  p_session_id:id,p_score_total:428,p_spot_count:12,p_targets_shot:20,p_arrows_shot:60,
 }});
});
test("rejects incoherent score summaries before RPC",async()=>{
 const c=client(null);
 await assert.rejects(saveMyArcherTrainingResult(c.rpcClient,{sessionId:id,scoreTotal:50,spotCount:6,arrowsShot:5}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingResult(c.rpcClient,{sessionId:id,scoreTotal:null,spotCount:1}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingResult(c.rpcClient,{sessionId:"bad",scoreTotal:10}),ArcherTrainingSessionServiceError);
 assert.equal(c.calls.length,0);
});

test("lists the owner's private arrow-by-arrow scorecard",async()=>{
 const c=client([{id, target_number:2,shot_number:1,result:"hit",zone_code:"KILL",points:20,is_spot:true,created_at:"2026-12-20T10:00:00Z",updated_at:"2026-12-20T10:00:00Z"}]);
 const rows=await listMyArcherTrainingScorecard(c.rpcClient,id);
 assert.equal(rows[0].points,20);
 assert.deepEqual(c.calls[0],{name:"get_my_archer_training_scorecard",args:{p_session_id:id}});
});
test("saves a private arrow impact using frozen target, component, lane and zone IDs",async()=>{
 const c=client(id);
 await saveMyArcherTrainingArrow(c.rpcClient,{
  sessionId:id,targetNumber:4,targetId:"52000000-0000-4000-8000-000000000052",
  targetComponentId:"52000000-0000-4000-8000-000000000053",
  targetPositionId:"52000000-0000-4000-8000-000000000054",
  shotNumber:2,result:"hit",hitZoneId:"52000000-0000-4000-8000-000000000055",zoneCode:"WOUND",isSpot:false,
 });
 assert.deepEqual(c.calls[0],{name:"save_my_archer_training_arrow",args:{
  p_session_id:id,p_target_number:4,p_target_id:"52000000-0000-4000-8000-000000000052",
  p_target_component_id:"52000000-0000-4000-8000-000000000053",
  p_target_position_id:"52000000-0000-4000-8000-000000000054",
  p_shot_number:2,p_result:"hit",p_hit_zone_id:"52000000-0000-4000-8000-000000000055",
  p_zone_code:"WOUND",p_is_spot:false,
 }});
});
test("rejects arrow impacts with invalid IDs or inconsistent hit metadata",async()=>{
 const c=client(id);
 await assert.rejects(saveMyArcherTrainingArrow(c.rpcClient,{sessionId:id,targetNumber:1,targetId:"bad",shotNumber:1,result:"miss"}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingArrow(c.rpcClient,{sessionId:id,targetNumber:1,targetId:"52000000-0000-4000-8000-000000000052",shotNumber:1,result:"hit",zoneCode:"KILL"}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingArrow(c.rpcClient,{sessionId:id,targetNumber:1,targetId:"52000000-0000-4000-8000-000000000052",shotNumber:1,result:"miss",zoneCode:"KILL"}),ArcherTrainingSessionServiceError);
 assert.equal(c.calls.length,0);
});
test("saves a validated arrow mark",async()=>{
 const c=client(id);
 await saveMyArcherTrainingScorecardShot(c.rpcClient,{sessionId:id,targetNumber:4,shotNumber:2,result:"hit",zoneCode:"WOUND",points:14,isSpot:false});
 assert.deepEqual(c.calls[0],{name:"save_my_archer_training_scorecard_shot",args:{
  p_session_id:id,p_target_number:4,p_shot_number:2,p_result:"hit",p_zone_code:"WOUND",p_points:14,p_is_spot:false,
 }});
});
test("rejects incoherent arrow marks before RPC",async()=>{
 const c=client(id);
 await assert.rejects(saveMyArcherTrainingScorecardShot(c.rpcClient,{sessionId:id,targetNumber:1,shotNumber:1,result:"hit",points:20}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingScorecardShot(c.rpcClient,{sessionId:id,targetNumber:1,shotNumber:1,result:"miss",zoneCode:"KILL"}),ArcherTrainingSessionServiceError);
 await assert.rejects(saveMyArcherTrainingScorecardShot(c.rpcClient,{sessionId:id,targetNumber:0,shotNumber:1,result:"hit",zoneCode:"KILL",points:20}),ArcherTrainingSessionServiceError);
 assert.equal(c.calls.length,0);
});
test("deletes only a valid arrow mark identifier",async()=>{
 const c=client(null);
 await deleteMyArcherTrainingScorecardShot(c.rpcClient,id);
 assert.deepEqual(c.calls[0],{name:"delete_my_archer_training_scorecard_shot",args:{p_shot_id:id}});
 await assert.rejects(deleteMyArcherTrainingScorecardShot(c.rpcClient,"bad"),ArcherTrainingSessionServiceError);
});

test("sets the V1 individual or collective training mode through its owner-scoped RPC",async()=>{
 const c=client(null);
 await setMyArcherTrainingMode(c.rpcClient,id,"collective");
 assert.deepEqual(c.calls[0],{name:"set_my_archer_training_mode",args:{p_session_id:id,p_training_mode:"collective"}});
 await assert.rejects(setMyArcherTrainingMode(c.rpcClient,"bad","collective"),ArcherTrainingSessionServiceError);
 await assert.rejects(setMyArcherTrainingMode(c.rpcClient,id,"other" as never),ArcherTrainingSessionServiceError);
 assert.equal(c.calls.length,1);
});
