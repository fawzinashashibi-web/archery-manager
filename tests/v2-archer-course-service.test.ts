import assert from "node:assert/strict";
import test from "node:test";
import type {ActivityCourseSnapshot} from "../lib/models/activity-course-snapshot";
import {isActivityCourseSnapshot} from "../lib/models/activity-course-snapshot-validation";
import {appendMyArcherTrainingOpenCourseTargets,duplicateMyArcherTrainingCourse,listMyArcherTrainingCourses,renameMyArcherTrainingCourse,reorderMyArcherTrainingCourses,saveMyArcherTrainingCourse,saveMyArcherTrainingCourseEquipment,validateMyArcherTrainingOpenCourseTargetCount,ArcherTrainingCourseServiceError,type ArcherTrainingCourseRpcClient} from "../lib/v2/archer/course-service";
const sessionId="52000000-0000-4000-8000-000000000051",courseRowId="52000000-0000-4000-8000-000000000052";
const snapshot = ({
 id:"snapshot-1",activityId:"activity-1",courseId:"course-1",capturedAt:"2026-12-27T08:00:00.000Z",createdAt:"2026-12-27T08:00:00.000Z",
 course:{id:"course-1",activityId:"activity-1",name:"Parcours matin",order:1,shootingFormatId:"format-1",scoringCategoryId:"category-1",createdAt:"2026-12-27T08:00:00.000Z"},
 rulesetSnapshot:{id:"rules-1",courseId:"course-1",rulesetId:"rules-1",rulesetName:"Amical",rulesetVersion:"1",capturedAt:"2026-12-27T08:00:00.000Z",createdAt:"2026-12-27T08:00:00.000Z",configuration:{
  categories:[{id:"category-1",code:"OPEN",name:"Toutes catégories"}],scoringRules:[],shootingRules:[],targetZones:[],shootingFormats:[{id:"format-1",name:"Format de test",arrowsPerShootingUnit:1,stopAfterScoringHit:false,scoreAggregation:"sum",spotCounting:{enabled:false}}],
 }},
 targets:[{target:{id:"target-1",activityId:"activity-1",courseId:"course-1",number:"1",kind:"simple",targetTypeId:"3d",createdAt:"2026-12-27T08:00:00.000Z"},components:[],positions:[],componentPositions:[],shootingConfigurations:[]}],
} as ActivityCourseSnapshot);
function client(data:unknown,error:{message:string;code?:string}|null=null){
 const calls:Array<{name:string;args?:Record<string,unknown>}>=[];
 const rpcClient:ArcherTrainingCourseRpcClient={rpc:async(name,args)=>{calls.push({name,args});return{data,error};}};
 return{rpcClient,calls};
}
test("shared activity course validation accepts reusable V1-shaped snapshots",()=>{
 assert.equal(isActivityCourseSnapshot(snapshot),true);
 assert.equal(isActivityCourseSnapshot({...snapshot,targets:[]}),false);
 assert.equal(isActivityCourseSnapshot({...snapshot,rulesetSnapshot:undefined}),false);
 assert.equal(isActivityCourseSnapshot({...snapshot,targets:[{...snapshot.targets[0],components:[{component:{id:"component-1",activityTargetId:"other-target",order:1}}]}]}),false);
});

test("lists and parses activity-specific course snapshots",async()=>{
 const c=client([{id:courseRowId,session_id:sessionId,course_order:1,course_name:"Parcours matin",configuration_snapshot:snapshot,created_at:"2026-12-27T08:00:00Z"}]);
 const rows=await listMyArcherTrainingCourses(c.rpcClient,sessionId);
 assert.equal(rows[0].configuration_snapshot.course.name,"Parcours matin");
 assert.equal(c.calls[0].name,"get_my_archer_training_courses");
});
test("saves a V1-shaped immutable snapshot without flattening its targets",async()=>{
 const c=client(courseRowId);
 await saveMyArcherTrainingCourse(c.rpcClient,{sessionId,courseOrder:1,courseName:" Parcours matin ",configurationSnapshot:snapshot});
 assert.deepEqual(c.calls[0],{name:"save_my_archer_training_course",args:{
  p_session_id:sessionId,p_course_order:1,p_course_name:"Parcours matin",p_configuration_snapshot:snapshot,
 }});
});
test("rejects snapshots without frozen scoring format or unique target IDs",async()=>{
 const c=client(courseRowId);
 await assert.rejects(saveMyArcherTrainingCourse(c.rpcClient,{sessionId,courseOrder:1,courseName:"Parcours",configurationSnapshot:{...snapshot,rulesetSnapshot:{...snapshot.rulesetSnapshot,configuration:{...snapshot.rulesetSnapshot!.configuration,shootingFormats:[]}}} as never}),ArcherTrainingCourseServiceError);
 await assert.rejects(saveMyArcherTrainingCourse(c.rpcClient,{sessionId,courseOrder:1,courseName:"Parcours",configurationSnapshot:{...snapshot,targets:[...snapshot.targets,...snapshot.targets]} as never}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,0);
});
test("rejects component-to-lane associations that reference missing components or lanes",async()=>{
 const c=client(courseRowId);
 const invalid={...snapshot,targets:[{...snapshot.targets[0],components:[{component:{id:"component-1",activityTargetId:"target-1",order:1,targetTypeId:"3d",createdAt:"2026-12-27T08:00:00Z"}}],positions:[{id:"lane-1",activityTargetId:"target-1",order:1,code:"A"}],componentPositions:[{id:"association-1",targetComponentId:"component-1",targetPositionId:"missing-lane",order:1}],shootingConfigurations:[{configuration:{id:"shoot-1",activityTargetId:"target-1",shootingFormatId:"format-1"}}]}]};
 await assert.rejects(saveMyArcherTrainingCourse(c.rpcClient,{sessionId,courseOrder:1,courseName:"Parcours",configurationSnapshot:invalid as never}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,0);
});
test("rejects duplicate lane codes and invalid target scoring overrides",async()=>{
 const c=client(courseRowId);
 const duplicateLanes={...snapshot,targets:[{...snapshot.targets[0],positions:[{id:"lane-1",activityTargetId:"target-1",order:1,code:"A"},{id:"lane-2",activityTargetId:"target-1",order:2,code:"a"}]}]};
 const invalidOverride={...snapshot,targets:[{...snapshot.targets[0],shootingConfigurations:[{configuration:{id:"shoot-1",activityTargetId:"target-1",shootingFormatId:"format-1",scoreAggregation:"average"}}]}]};
 await assert.rejects(saveMyArcherTrainingCourse(c.rpcClient,{sessionId,courseOrder:1,courseName:"Parcours",configurationSnapshot:duplicateLanes as never}),ArcherTrainingCourseServiceError);
 await assert.rejects(saveMyArcherTrainingCourse(c.rpcClient,{sessionId,courseOrder:1,courseName:"Parcours",configurationSnapshot:invalidOverride as never}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,0);
});
test("rejects malformed course rows and invalid session IDs",async()=>{
 await assert.rejects(listMyArcherTrainingCourses(client([{}]).rpcClient,sessionId),ArcherTrainingCourseServiceError);
 await assert.rejects(listMyArcherTrainingCourses(client([]).rpcClient,"bad"),ArcherTrainingCourseServiceError);
});
test("surfaces owner and immutable-order authorization conflicts",async()=>{
 const c=client(null,{message:"Course order already exists",code:"23505"});
 await assert.rejects(saveMyArcherTrainingCourse(c.rpcClient,{sessionId,courseOrder:1,courseName:"Parcours",configurationSnapshot:snapshot}),e=>e instanceof ArcherTrainingCourseServiceError&&e.code==="23505");
});

test("validates and returns the final target count of a collective Open course",async()=>{
 const c=client({course_id:courseRowId,validated_target_count:12,target_count_validated_at:"2026-12-27T18:00:00Z"});
 const result=await validateMyArcherTrainingOpenCourseTargetCount(c.rpcClient,{courseId:courseRowId,targetCount:12});
 assert.deepEqual(result,{courseId:courseRowId,targetCount:12,validatedAt:"2026-12-27T18:00:00Z"});
 assert.deepEqual(c.calls[0],{name:"validate_my_archer_training_open_course_target_count",args:{p_course_id:courseRowId,p_target_count:12}});
});
test("rejects invalid final target counts before calling the database",async()=>{
 const c=client(null);
 await assert.rejects(validateMyArcherTrainingOpenCourseTargetCount(c.rpcClient,{courseId:courseRowId,targetCount:0}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,0);
});

test("appends only newly numbered targets to an existing Open course through its owner RPC",async()=>{
 const appendSnapshot={...snapshot,courseId:"course-1",activityId:sessionId,course:{...snapshot.course,id:"course-1",targetMode:"open" as const},targets:[{...snapshot.targets[0],target:{...snapshot.targets[0].target,activityId:sessionId,courseId:"course-1",number:"2"}}]};
 const c=client({course_id:courseRowId,added_count:1,total_count:2});
 const result=await appendMyArcherTrainingOpenCourseTargets(c.rpcClient,{courseId:"52000000-0000-4000-8000-000000000052",configurationSnapshot:appendSnapshot});
 assert.deepEqual(result,{courseId:"52000000-0000-4000-8000-000000000052",addedCount:1,totalCount:2});
 assert.equal(c.calls[0]?.name,"append_my_archer_training_open_course_targets");
 assert.equal(c.calls[0]?.args?.p_configuration_snapshot,appendSnapshot);
});
test("rejects append payloads that are not Open course snapshots",async()=>{
 const c=client(null);
 await assert.rejects(appendMyArcherTrainingOpenCourseTargets(c.rpcClient,{courseId:courseRowId,configurationSnapshot:snapshot}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,0);
});

test("renames course metadata without resubmitting or changing its frozen snapshot",async()=>{
 const c=client(courseRowId);
 const result=await renameMyArcherTrainingCourse(c.rpcClient,{courseId:courseRowId,courseName:"  Parcours soir  "});
 assert.equal(result,courseRowId);
 assert.deepEqual(c.calls[0],{name:"rename_my_archer_training_course",args:{p_course_id:courseRowId,p_course_name:"Parcours soir"}});
});
test("rejects invalid course rename requests before calling the database",async()=>{
 const c=client(null);
 await assert.rejects(renameMyArcherTrainingCourse(c.rpcClient,{courseId:"bad",courseName:"Parcours"}),ArcherTrainingCourseServiceError);
 await assert.rejects(renameMyArcherTrainingCourse(c.rpcClient,{courseId:courseRowId,courseName:"   "}),ArcherTrainingCourseServiceError);
 await assert.rejects(renameMyArcherTrainingCourse(c.rpcClient,{courseId:courseRowId,courseName:"x".repeat(161)}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,0);
});

test("reorders a complete session course list through the owner RPC",async()=>{
 const c=client(2);
 const courseIds=[courseRowId,"52000000-0000-4000-8000-000000000053"];
 const result=await reorderMyArcherTrainingCourses(c.rpcClient,{sessionId,courseIds});
 assert.equal(result,2);
 assert.deepEqual(c.calls[0],{name:"reorder_my_archer_training_courses",args:{p_session_id:sessionId,p_course_ids:courseIds}});
});
test("rejects incomplete or duplicate course ordering before calling the database",async()=>{
 const c=client(1);
 await assert.rejects(reorderMyArcherTrainingCourses(c.rpcClient,{sessionId,courseIds:[]}),ArcherTrainingCourseServiceError);
 await assert.rejects(reorderMyArcherTrainingCourses(c.rpcClient,{sessionId,courseIds:[courseRowId,courseRowId]}),ArcherTrainingCourseServiceError);
 await assert.rejects(reorderMyArcherTrainingCourses(c.rpcClient,{sessionId:"bad",courseIds:[courseRowId]}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,0);
});

test("duplicates a course only through the owner-scoped RPC",async()=>{
 const c=client(courseRowId);
 const result=await duplicateMyArcherTrainingCourse(c.rpcClient,{courseId:courseRowId});
 assert.equal(result,courseRowId);
 assert.deepEqual(c.calls[0],{name:"duplicate_my_archer_training_course",args:{p_course_id:courseRowId,p_course_name:null}});
});
test("rejects invalid course duplication requests before calling the database",async()=>{
 const c=client(null);
 await assert.rejects(duplicateMyArcherTrainingCourse(c.rpcClient,{courseId:"bad"}),ArcherTrainingCourseServiceError);
 await assert.rejects(duplicateMyArcherTrainingCourse(c.rpcClient,{courseId:courseRowId,courseName:"x".repeat(161)}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,0);
});

test("confirms optional bow and sight characteristics on an individual course scorecard",async()=>{
 const c=client("2026-12-28T18:00:00.000Z");
 const confirmed=await saveMyArcherTrainingCourseEquipment(c.rpcClient,{courseId:courseRowId,bowType:"compound",sightUsed:false});
 assert.equal(confirmed,"2026-12-28T18:00:00.000Z");
 assert.deepEqual(c.calls[0],{name:"set_my_archer_training_course_equipment",args:{
  p_course_id:courseRowId,p_bow_type:"compound",p_sight_used:false,
 }});
});
test("allows intentionally blank individual training equipment and rejects invalid values",async()=>{
 const c=client("2026-12-28T18:00:00.000Z");
 await saveMyArcherTrainingCourseEquipment(c.rpcClient,{courseId:courseRowId,bowType:null,sightUsed:null});
 assert.deepEqual(c.calls[0]?.args,{p_course_id:courseRowId,p_bow_type:null,p_sight_used:null});
 await assert.rejects(saveMyArcherTrainingCourseEquipment(c.rpcClient,{courseId:courseRowId,bowType:"crossbow" as never,sightUsed:false}),ArcherTrainingCourseServiceError);
 assert.equal(c.calls.length,1);
});
