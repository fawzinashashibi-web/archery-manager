export interface ArcherTrainingSession {
  id: string;
  training_date: string;
  planned_start_at: string | null;
  planned_end_at: string | null;
  actual_end_at: string | null;
  title: string;
  location: string | null;
  duration_minutes: number | null;
  notes: string;
  training_mode: "individual" | "collective";
  score_total: number | null;
  spot_count: number | null;
  targets_shot: number | null;
  arrows_shot: number | null;
  created_at: string;
  updated_at: string;
}
export interface ArcherTrainingSessionRpcClient {
  rpc(name: string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>;
}
export class ArcherTrainingSessionServiceError extends Error {
  readonly code?:string;
  constructor(message:string,code?:string){super(message);this.name="ArcherTrainingSessionServiceError";this.code=code;}
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DATE=/^\d{4}-\d{2}-\d{2}$/;
function record(value:unknown):value is Record<string,unknown>{return value!==null&&typeof value==="object"&&!Array.isArray(value);}
function validDate(value:string):boolean{
 if(!DATE.test(value))return false;
 const [year,month,day]=value.split("-").map(Number);
 const parsed=new Date(Date.UTC(year,month-1,day));
 return parsed.getUTCFullYear()===year&&parsed.getUTCMonth()===month-1&&parsed.getUTCDate()===day;
}
function validLocalDateTime(value:string):boolean{
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value))return false;
 const [date,time]=value.split("T"),[year,month,day]=date.split("-").map(Number),[hour,minute,second=0]=time.split(":").map(Number);
 const parsed=new Date(Date.UTC(year,month-1,day,hour,minute,second));
 return parsed.getUTCFullYear()===year&&parsed.getUTCMonth()===month-1&&parsed.getUTCDate()===day&&parsed.getUTCHours()===hour&&parsed.getUTCMinutes()===minute&&parsed.getUTCSeconds()===second;
}
function parseSession(value:unknown):ArcherTrainingSession{
 if(!record(value)||typeof value.id!=="string"||!UUID.test(value.id)||
  typeof value.training_date!=="string"||!validDate(value.training_date)||
  ![value.planned_start_at,value.planned_end_at].every((v)=>v===null||(typeof v==="string"&&validLocalDateTime(v)))||
  !(value.actual_end_at===null||typeof value.actual_end_at==="string")||
  typeof value.title!=="string"||!(value.location===null||typeof value.location==="string")||
  !(value.duration_minutes===null||(typeof value.duration_minutes==="number"&&Number.isInteger(value.duration_minutes)&&value.duration_minutes>=1&&value.duration_minutes<=1440))||
  typeof value.notes!=="string"||
  !["individual","collective"].includes(String(value.training_mode))||
  ![value.score_total,value.spot_count,value.targets_shot,value.arrows_shot].every((v)=>v===null||(typeof v==="number"&&Number.isInteger(v)))||
  typeof value.created_at!=="string"||typeof value.updated_at!=="string"){
  throw new ArcherTrainingSessionServiceError("The private training journal RPC returned an invalid session");
 }
 return value as unknown as ArcherTrainingSession;
}
export async function listMyArcherTrainingSessions(client:ArcherTrainingSessionRpcClient):Promise<ArcherTrainingSession[]>{
 const result=await client.rpc("get_my_archer_training_sessions");
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
 if(!Array.isArray(result.data))throw new ArcherTrainingSessionServiceError("The private training journal RPC returned an invalid list");
 return result.data.map(parseSession);
}
export async function saveMyArcherTrainingSession(client:ArcherTrainingSessionRpcClient,input:{
 sessionId?:string;trainingDate:string;startsAt:string;endsAt?:string;title:string;location?:string;durationMinutes?:number|null;notes?:string;
}):Promise<string>{
 const title=input.title.trim(),location=input.location?.trim()||null,notes=input.notes?.trim()??"",duration=input.durationMinutes??null;
 if((input.sessionId!==undefined&&!UUID.test(input.sessionId))||!validDate(input.trainingDate)||
  !validLocalDateTime(input.startsAt)||(input.endsAt!==undefined&&(!validLocalDateTime(input.endsAt)||input.endsAt<input.startsAt))||input.startsAt.slice(0,10)!==input.trainingDate||
  title.length<2||title.length>160||(location!==null&&location.length>240)||
  (duration!==null&&(!Number.isInteger(duration)||duration<1||duration>1440))||notes.length>4000){
  throw new ArcherTrainingSessionServiceError("Invalid personal training session");
 }
 const result=await client.rpc("save_my_archer_training_session_with_schedule",{
  p_training_date:input.trainingDate,p_title:title,p_location:location,p_duration_minutes:duration,
  p_notes:notes,p_session_id:input.sessionId??null,p_starts_at:input.startsAt,p_ends_at:input.endsAt??null,
 });
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingSessionServiceError("The save session RPC did not return a valid UUID");
 return result.data;
}
export async function deleteMyArcherTrainingSession(client:ArcherTrainingSessionRpcClient,sessionId:string):Promise<void>{
 if(!UUID.test(sessionId))throw new ArcherTrainingSessionServiceError("Invalid training session identifier");
 const result=await client.rpc("delete_my_archer_training_session",{p_session_id:sessionId});
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
}

export async function saveMyArcherTrainingResult(client:ArcherTrainingSessionRpcClient,input:{
 sessionId:string;scoreTotal:number|null;spotCount?:number|null;targetsShot?:number|null;arrowsShot?:number|null;
}):Promise<void>{
 const spotCount=input.spotCount??null,targetsShot=input.targetsShot??null,arrowsShot=input.arrowsShot??null;
 if(!UUID.test(input.sessionId)||
  (input.scoreTotal!==null&&(!Number.isInteger(input.scoreTotal)||input.scoreTotal<0||input.scoreTotal>100000))||
  (spotCount!==null&&(!Number.isInteger(spotCount)||spotCount<0||spotCount>10000))||
  (targetsShot!==null&&(!Number.isInteger(targetsShot)||targetsShot<1||targetsShot>1000))||
  (arrowsShot!==null&&(!Number.isInteger(arrowsShot)||arrowsShot<1||arrowsShot>10000))||
  (spotCount!==null&&arrowsShot!==null&&spotCount>arrowsShot)||
  (input.scoreTotal===null&&(spotCount!==null||targetsShot!==null||arrowsShot!==null))){
  throw new ArcherTrainingSessionServiceError("Invalid personal training result");
 }
 const result=await client.rpc("save_my_archer_training_result",{
  p_session_id:input.sessionId,p_score_total:input.scoreTotal,p_spot_count:spotCount,
  p_targets_shot:targetsShot,p_arrows_shot:arrowsShot,
 });
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
}

export interface ArcherTrainingScorecardShot{
 id:string;target_number:number;shot_number:number;result:"hit"|"miss"|"not_shot";
 target_id?:string|null;target_component_id?:string|null;target_position_id?:string|null;hit_zone_id?:string|null;
 zone_code:string|null;points:number;is_spot:boolean;created_at:string;updated_at:string;
}
function parseScorecardShot(value:unknown):ArcherTrainingScorecardShot{
 if(!record(value)||typeof value.id!=="string"||!UUID.test(value.id)||
  !Number.isInteger(value.target_number)||Number(value.target_number)<1||Number(value.target_number)>1000||
  !Number.isInteger(value.shot_number)||Number(value.shot_number)<1||Number(value.shot_number)>20||
  !["hit","miss","not_shot"].includes(String(value.result))||
  !(value.zone_code===null||typeof value.zone_code==="string")||
  !Number.isInteger(value.points)||Number(value.points)<0||Number(value.points)>100||
  (value.target_id!==undefined&&value.target_id!==null&&(typeof value.target_id!=="string"||!UUID.test(value.target_id)))||
  (value.target_component_id!==undefined&&value.target_component_id!==null&&(typeof value.target_component_id!=="string"||!UUID.test(value.target_component_id)))||
  (value.target_position_id!==undefined&&value.target_position_id!==null&&(typeof value.target_position_id!=="string"||!UUID.test(value.target_position_id)))||
  (value.hit_zone_id!==undefined&&value.hit_zone_id!==null&&(typeof value.hit_zone_id!=="string"||!UUID.test(value.hit_zone_id)))||
  typeof value.is_spot!=="boolean"||typeof value.created_at!=="string"||typeof value.updated_at!=="string"){
  throw new ArcherTrainingSessionServiceError("The private scorecard RPC returned an invalid arrow mark");
 }
 return value as unknown as ArcherTrainingScorecardShot;
}
export async function listMyArcherTrainingScorecard(client:ArcherTrainingSessionRpcClient,sessionId:string):Promise<ArcherTrainingScorecardShot[]>{
 if(!UUID.test(sessionId))throw new ArcherTrainingSessionServiceError("Invalid training session identifier");
 const result=await client.rpc("get_my_archer_training_scorecard",{p_session_id:sessionId});
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
 if(!Array.isArray(result.data))throw new ArcherTrainingSessionServiceError("The private scorecard RPC returned an invalid list");
 return result.data.map(parseScorecardShot);
}
export async function saveMyArcherTrainingScorecardShot(client:ArcherTrainingSessionRpcClient,input:{
 sessionId:string;targetNumber:number;shotNumber:number;result:"hit"|"miss"|"not_shot";
 zoneCode?:string|null;points?:number;isSpot?:boolean;
}):Promise<string>{
 const zoneCode=input.zoneCode?.trim()||null,points=input.points??0,isSpot=input.isSpot??false;
 if(!UUID.test(input.sessionId)||!Number.isInteger(input.targetNumber)||input.targetNumber<1||input.targetNumber>1000||
  !Number.isInteger(input.shotNumber)||input.shotNumber<1||input.shotNumber>20||
  !["hit","miss","not_shot"].includes(input.result)||!Number.isInteger(points)||points<0||points>100||
  (zoneCode!==null&&zoneCode.length>40)||(input.result==="hit"&&zoneCode===null)||
  (input.result!=="hit"&&(zoneCode!==null||points!==0||isSpot))){
  throw new ArcherTrainingSessionServiceError("Invalid arrow mark");
 }
 const result=await client.rpc("save_my_archer_training_scorecard_shot",{
  p_session_id:input.sessionId,p_target_number:input.targetNumber,p_shot_number:input.shotNumber,
  p_result:input.result,p_zone_code:zoneCode,p_points:points,p_is_spot:isSpot,
 });
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingSessionServiceError("The scorecard RPC did not return a valid UUID");
 return result.data;
}
export async function saveMyArcherTrainingArrow(client:ArcherTrainingSessionRpcClient,input:{
 sessionId:string;targetNumber:number;targetId:string;targetComponentId?:string;targetPositionId?:string;
 shotNumber:number;result:"hit"|"miss"|"not_shot";hitZoneId?:string;zoneCode?:string;isSpot?:boolean;
}):Promise<string>{
 const zoneCode=input.zoneCode?.trim()||null,hitZoneId=input.hitZoneId??null,isSpot=input.isSpot??false;
 if(!UUID.test(input.sessionId)||!UUID.test(input.targetId)||
  (input.targetComponentId!==undefined&&!UUID.test(input.targetComponentId))||
  (input.targetPositionId!==undefined&&!UUID.test(input.targetPositionId))||
  !Number.isInteger(input.targetNumber)||input.targetNumber<1||input.targetNumber>1000||
  !Number.isInteger(input.shotNumber)||input.shotNumber<1||input.shotNumber>20||
  !["hit","miss","not_shot"].includes(input.result)||
  (input.result==="hit"&&(!hitZoneId||!UUID.test(hitZoneId)||!zoneCode||zoneCode.length>40))||
  (input.result!=="hit"&&(hitZoneId!==null||zoneCode!==null||isSpot))){
  throw new ArcherTrainingSessionServiceError("Invalid arrow impact");
 }
 const result=await client.rpc("save_my_archer_training_arrow",{
  p_session_id:input.sessionId,p_target_number:input.targetNumber,p_target_id:input.targetId,
  p_target_component_id:input.targetComponentId??null,p_target_position_id:input.targetPositionId??null,
  p_shot_number:input.shotNumber,p_result:input.result,p_hit_zone_id:hitZoneId,
  p_zone_code:zoneCode,p_is_spot:isSpot,
 });
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingSessionServiceError("The arrow impact RPC did not return a valid UUID");
 return result.data;
}
export async function deleteMyArcherTrainingScorecardShot(client:ArcherTrainingSessionRpcClient,shotId:string):Promise<void>{
 if(!UUID.test(shotId))throw new ArcherTrainingSessionServiceError("Invalid arrow mark identifier");
 const result=await client.rpc("delete_my_archer_training_scorecard_shot",{p_shot_id:shotId});
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
}

export async function setMyArcherTrainingMode(client:ArcherTrainingSessionRpcClient,sessionId:string,trainingMode:"individual"|"collective"):Promise<void>{
 if(!UUID.test(sessionId)||!["individual","collective"].includes(trainingMode))
  throw new ArcherTrainingSessionServiceError("Invalid training mode");
 const result=await client.rpc("set_my_archer_training_mode",{p_session_id:sessionId,p_training_mode:trainingMode});
 if(result.error)throw new ArcherTrainingSessionServiceError(result.error.message,result.error.code);
}
