import type { ActivityCourseSnapshot } from "@/lib/models";
import { isActivityCourseSnapshot } from "@/lib/models/activity-course-snapshot-validation";

export interface ArcherTrainingCourse {
 id:string;
 session_id:string;
 course_order:number;
 course_name:string;
 configuration_snapshot:ActivityCourseSnapshot;
 created_at:string;
 validated_target_count:number|null;
 target_count_validated_at:string|null;
 bow_type:"compound"|"recurve"|"longbow"|"historical_bow"|null;
 sight_used:boolean|null;
 equipment_confirmed_at:string|null;
}
export interface ArcherTrainingCourseRpcClient {
 rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>;
}
export class ArcherTrainingCourseServiceError extends Error {
 readonly code?:string;
 constructor(message:string,code?:string){super(message);this.name="ArcherTrainingCourseServiceError";this.code=code;}
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function record(value:unknown):value is Record<string,unknown>{return value!==null&&typeof value==="object"&&!Array.isArray(value);}

function parseCourse(value:unknown):ArcherTrainingCourse{
 if(!record(value)||typeof value.id!=="string"||!UUID.test(value.id)||
  typeof value.session_id!=="string"||!UUID.test(value.session_id)||
  !Number.isInteger(value.course_order)||Number(value.course_order)<1||Number(value.course_order)>100||
  typeof value.course_name!=="string"||typeof value.created_at!=="string"||
  (value.validated_target_count!==null&&value.validated_target_count!==undefined&&(!Number.isInteger(value.validated_target_count)||Number(value.validated_target_count)<1||Number(value.validated_target_count)>1000))||
  (value.target_count_validated_at!==null&&value.target_count_validated_at!==undefined&&typeof value.target_count_validated_at!=="string")||
  !(value.bow_type===undefined||value.bow_type===null||["compound","recurve","longbow","historical_bow"].includes(String(value.bow_type)))||
  !(value.sight_used===undefined||value.sight_used===null||typeof value.sight_used==="boolean")||
  !(value.equipment_confirmed_at===undefined||value.equipment_confirmed_at===null||typeof value.equipment_confirmed_at==="string")||
  !isActivityCourseSnapshot(value.configuration_snapshot)){
  throw new ArcherTrainingCourseServiceError("The private course RPC returned an invalid course snapshot");
 }
 return value as unknown as ArcherTrainingCourse;
}
export async function listMyArcherTrainingCourses(client:ArcherTrainingCourseRpcClient,sessionId:string):Promise<ArcherTrainingCourse[]>{
 if(!UUID.test(sessionId))throw new ArcherTrainingCourseServiceError("Invalid training session identifier");
 const result=await client.rpc("get_my_archer_training_courses",{p_session_id:sessionId});
 if(result.error)throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(!Array.isArray(result.data))throw new ArcherTrainingCourseServiceError("The private course RPC returned an invalid list");
 return result.data.map(parseCourse);
}
export async function saveMyArcherTrainingCourse(client:ArcherTrainingCourseRpcClient,input:{
 sessionId:string;courseOrder:number;courseName:string;configurationSnapshot:ActivityCourseSnapshot;
}):Promise<string>{
 const name=input.courseName.trim();
 if(!UUID.test(input.sessionId)||!Number.isInteger(input.courseOrder)||input.courseOrder<1||input.courseOrder>100||
  name.length<1||name.length>160||!isActivityCourseSnapshot(input.configurationSnapshot)){
  throw new ArcherTrainingCourseServiceError("Invalid V1 course configuration snapshot");
 }
 const result=await client.rpc("save_my_archer_training_course",{
  p_session_id:input.sessionId,p_course_order:input.courseOrder,p_course_name:name,
  p_configuration_snapshot:input.configurationSnapshot,
 });
 if(result.error)throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingCourseServiceError("The save course RPC did not return a valid UUID");
 return result.data;
}

export async function updateMyArcherTrainingCourse(client:ArcherTrainingCourseRpcClient,input:{
 courseId:string;sessionId:string;courseOrder:number;courseName:string;configurationSnapshot:ActivityCourseSnapshot;
}):Promise<string>{
 const name=input.courseName.trim();
 if(!UUID.test(input.courseId)||!UUID.test(input.sessionId)||!Number.isInteger(input.courseOrder)||input.courseOrder<1||input.courseOrder>100||
  name.length<1||name.length>160||!isActivityCourseSnapshot(input.configurationSnapshot)||
  input.configurationSnapshot.course.id!==input.configurationSnapshot.courseId){
  throw new ArcherTrainingCourseServiceError("Invalid training course update snapshot");
 }
 const result=await client.rpc("update_my_archer_training_course",{
  p_course_id:input.courseId,p_session_id:input.sessionId,p_course_order:input.courseOrder,
  p_course_name:name,p_configuration_snapshot:input.configurationSnapshot,
 });
 if(result.error)throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(result.data!==input.courseId)throw new ArcherTrainingCourseServiceError("The update course RPC returned an invalid course identifier");
 return input.courseId;
}

export async function reorderMyArcherTrainingCourses(client:ArcherTrainingCourseRpcClient,input:{sessionId:string;courseIds:string[]}):Promise<number>{
 if(!UUID.test(input.sessionId)||!Array.isArray(input.courseIds)||input.courseIds.length<1||input.courseIds.length>100||input.courseIds.some(id=>!UUID.test(id))||new Set(input.courseIds).size!==input.courseIds.length){
  throw new ArcherTrainingCourseServiceError("Invalid course ordering request");
 }
 const result=await client.rpc("reorder_my_archer_training_courses",{p_session_id:input.sessionId,p_course_ids:input.courseIds});
 if(result.error)throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(result.data!==input.courseIds.length)throw new ArcherTrainingCourseServiceError("The reorder course RPC returned an invalid course count");
 return input.courseIds.length;
}
export async function renameMyArcherTrainingCourse(client:ArcherTrainingCourseRpcClient,input:{courseId:string;courseName:string}):Promise<string>{
 const name=input.courseName.trim();
 if(!UUID.test(input.courseId)||name.length<1||name.length>160) throw new ArcherTrainingCourseServiceError("Course name must contain between 1 and 160 characters");
 const result=await client.rpc("rename_my_archer_training_course",{p_course_id:input.courseId,p_course_name:name});
 if(result.error) throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(result.data!==input.courseId) throw new ArcherTrainingCourseServiceError("The rename course RPC returned an invalid course identifier");
 return input.courseId;
}
export async function validateMyArcherTrainingOpenCourseTargetCount(
 client:ArcherTrainingCourseRpcClient,input:{courseId:string;targetCount:number}
):Promise<{courseId:string;targetCount:number;validatedAt:string}>{
 if(!UUID.test(input.courseId)||!Number.isInteger(input.targetCount)||input.targetCount<1||input.targetCount>1000){
  throw new ArcherTrainingCourseServiceError("The final target count must be between 1 and 1,000");
 }
 const result=await client.rpc("validate_my_archer_training_open_course_target_count",{
  p_course_id:input.courseId,p_target_count:input.targetCount,
 });
 if(result.error)throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(!record(result.data)||result.data.course_id!==input.courseId||
  result.data.validated_target_count!==input.targetCount||typeof result.data.target_count_validated_at!=="string"){
  throw new ArcherTrainingCourseServiceError("The Open course validation returned an invalid result");
 }
 return {courseId:input.courseId,targetCount:input.targetCount,validatedAt:result.data.target_count_validated_at};
}

export async function appendMyArcherTrainingOpenCourseTargets(client:ArcherTrainingCourseRpcClient,input:{
 courseId:string;configurationSnapshot:ActivityCourseSnapshot;
}):Promise<{courseId:string;addedCount:number;totalCount:number}>{
 const snapshot=input.configurationSnapshot;
 if(!UUID.test(input.courseId)||!isActivityCourseSnapshot(snapshot)||
  snapshot.courseId!==snapshot.course.id||snapshot.course.targetMode!=="open"||
  snapshot.targets.some((target)=>target.target.courseId!==snapshot.course.id||target.target.activityId!==snapshot.activityId)){
  throw new ArcherTrainingCourseServiceError("Invalid Open course target append payload");
 }
 const result=await client.rpc("append_my_archer_training_open_course_targets",{
  p_course_id:input.courseId,p_configuration_snapshot:snapshot,
 });
 if(result.error)throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(!record(result.data)||result.data.course_id!==input.courseId||
  !Number.isInteger(result.data.added_count)||Number(result.data.added_count)!==snapshot.targets.length||
  !Number.isInteger(result.data.total_count)||Number(result.data.total_count)<Number(result.data.added_count)||Number(result.data.total_count)>1000){
  throw new ArcherTrainingCourseServiceError("The Open course target append returned an invalid result");
 }
 return {courseId:input.courseId,addedCount:Number(result.data.added_count),totalCount:Number(result.data.total_count)};
}

export async function duplicateMyArcherTrainingCourse(
 client:ArcherTrainingCourseRpcClient,input:{courseId:string;courseName?:string}
):Promise<string>{
 const name=input.courseName?.trim();
 if(!UUID.test(input.courseId)||(name!==undefined&&(name.length<1||name.length>160))){
  throw new ArcherTrainingCourseServiceError("Invalid course duplication request");
 }
 const result=await client.rpc("duplicate_my_archer_training_course",{
  p_course_id:input.courseId,p_course_name:name??null,
 });
 if(result.error)throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data)){
  throw new ArcherTrainingCourseServiceError("The duplicate course RPC did not return a valid course identifier");
 }
 return result.data;
}

export async function saveMyArcherTrainingCourseEquipment(
 client:ArcherTrainingCourseRpcClient,
 input:{courseId:string;bowType:"compound"|"recurve"|"longbow"|"historical_bow"|null;sightUsed:boolean|null}
):Promise<string>{
 if(!UUID.test(input.courseId)||
  (input.bowType!==null&&!["compound","recurve","longbow","historical_bow"].includes(input.bowType))||
  (input.sightUsed!==null&&typeof input.sightUsed!=="boolean")){
  throw new ArcherTrainingCourseServiceError("Invalid training course equipment");
 }
 const result=await client.rpc("set_my_archer_training_course_equipment",{
  p_course_id:input.courseId,p_bow_type:input.bowType,p_sight_used:input.sightUsed,
 });
 if(result.error)throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!Number.isFinite(Date.parse(result.data))){
  throw new ArcherTrainingCourseServiceError("The training equipment confirmation returned an invalid timestamp");
 }
 return result.data;
}

export async function deleteMyArcherTrainingCourse(
 client:ArcherTrainingCourseRpcClient,input:{courseId:string}
):Promise<void>{
 if(!UUID.test(input.courseId)) throw new ArcherTrainingCourseServiceError("Invalid course deletion request");
 const result=await client.rpc("delete_my_archer_training_course",{p_course_id:input.courseId});
 if(result.error) throw new ArcherTrainingCourseServiceError(result.error.message,result.error.code);
 if(result.data!==true) throw new ArcherTrainingCourseServiceError("The delete course RPC did not confirm deletion");
}
