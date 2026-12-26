import type { ActivityCourseSnapshot } from "@/lib/models";

export interface ArcherTrainingCourse {
 id:string;
 session_id:string;
 course_order:number;
 course_name:string;
 configuration_snapshot:ActivityCourseSnapshot;
 created_at:string;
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
function isCourseSnapshot(value:unknown):value is ActivityCourseSnapshot{
 if(!record(value)||typeof value.id!=="string"||typeof value.activityId!=="string"||
  typeof value.courseId!=="string"||!record(value.course)||!Array.isArray(value.targets)||
  value.targets.length<1||value.targets.length>1000||!record(value.rulesetSnapshot)||
  !record(value.rulesetSnapshot.configuration))return false;
 const course=value.course,configuration=value.rulesetSnapshot.configuration;
 if(typeof course.id!=="string"||typeof course.name!=="string"||
  typeof course.shootingFormatId!=="string"||
  !Array.isArray(configuration.shootingFormats)||
  !configuration.shootingFormats.some((format)=>record(format)&&format.id===course.shootingFormatId))return false;
 if(course.scoringCategoryId!==undefined&&(
  !Array.isArray(configuration.categories)||
  !configuration.categories.some((category)=>record(category)&&category.id===course.scoringCategoryId)
 ))return false;
 const ids=new Set<string>();
 for(const target of value.targets){
  if(!record(target)||!record(target.target)||typeof target.target.id!=="string"||
   typeof target.target.number!=="string"||!["simple","composite"].includes(String(target.target.kind))||
   ids.has(target.target.id))return false;
  ids.add(target.target.id);
 }
 return true;
}
function parseCourse(value:unknown):ArcherTrainingCourse{
 if(!record(value)||typeof value.id!=="string"||!UUID.test(value.id)||
  typeof value.session_id!=="string"||!UUID.test(value.session_id)||
  !Number.isInteger(value.course_order)||Number(value.course_order)<1||Number(value.course_order)>100||
  typeof value.course_name!=="string"||typeof value.created_at!=="string"||
  !isCourseSnapshot(value.configuration_snapshot)){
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
  name.length<1||name.length>160||!isCourseSnapshot(input.configurationSnapshot)){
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
