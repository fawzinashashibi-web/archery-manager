export interface ArcherTrainingParticipantArrow {
 id:string;target_number:number;target_id:string;target_component_id:string|null;target_position_id:string|null;
 shot_number:number;result:"hit"|"miss"|"not_shot";hit_zone_id:string|null;zone_code:string|null;
 is_spot:boolean;created_at:string;updated_at:string;
}
export interface ArcherTrainingParticipantArrowRpcClient {
 rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>;
}
export class ArcherTrainingParticipantArrowServiceError extends Error {
 readonly code?:string;
 constructor(message:string,code?:string){super(message);this.name="ArcherTrainingParticipantArrowServiceError";this.code=code;}
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function record(value:unknown):value is Record<string,unknown>{return value!==null&&typeof value==="object"&&!Array.isArray(value);}
function parseArrow(value:unknown):ArcherTrainingParticipantArrow{
 if(!record(value)||typeof value.id!=="string"||!UUID.test(value.id)||
  !Number.isInteger(value.target_number)||Number(value.target_number)<1||Number(value.target_number)>1000||
  typeof value.target_id!=="string"||!UUID.test(value.target_id)||
  !(value.target_component_id===null||(typeof value.target_component_id==="string"&&UUID.test(value.target_component_id)))||
  !(value.target_position_id===null||(typeof value.target_position_id==="string"&&UUID.test(value.target_position_id)))||
  !Number.isInteger(value.shot_number)||Number(value.shot_number)<1||Number(value.shot_number)>20||
  !["hit","miss","not_shot"].includes(String(value.result))||
  !(value.hit_zone_id===null||(typeof value.hit_zone_id==="string"&&UUID.test(value.hit_zone_id)))||
  !(value.zone_code===null||typeof value.zone_code==="string")||typeof value.is_spot!=="boolean"||
  typeof value.created_at!=="string"||typeof value.updated_at!=="string"){
  throw new ArcherTrainingParticipantArrowServiceError("The participant arrow RPC returned an invalid mark");
 }
 return value as unknown as ArcherTrainingParticipantArrow;
}
export async function listMyArcherTrainingParticipantArrows(client:ArcherTrainingParticipantArrowRpcClient,scorecardId:string):Promise<ArcherTrainingParticipantArrow[]>{
 if(!UUID.test(scorecardId))throw new ArcherTrainingParticipantArrowServiceError("Invalid score sheet identifier");
 const result=await client.rpc("get_my_archer_training_participant_scorecard_shots",{p_scorecard_id:scorecardId});
 if(result.error)throw new ArcherTrainingParticipantArrowServiceError(result.error.message,result.error.code);
 if(!Array.isArray(result.data))throw new ArcherTrainingParticipantArrowServiceError("The participant arrow RPC returned an invalid list");
 return result.data.map(parseArrow);
}
export async function saveMyArcherTrainingParticipantArrow(client:ArcherTrainingParticipantArrowRpcClient,input:{
 scorecardId:string;targetNumber:number;targetId:string;targetComponentId?:string;targetPositionId?:string;
 shotNumber:number;result:"hit"|"miss"|"not_shot";hitZoneId?:string;zoneCode?:string;isSpot?:boolean;
}):Promise<string>{
 const zoneCode=input.zoneCode?.trim()||null,hitZoneId=input.hitZoneId??null,isSpot=input.isSpot??false;
 if(!UUID.test(input.scorecardId)||!UUID.test(input.targetId)||
  (input.targetComponentId!==undefined&&!UUID.test(input.targetComponentId))||
  (input.targetPositionId!==undefined&&!UUID.test(input.targetPositionId))||
  !Number.isInteger(input.targetNumber)||input.targetNumber<1||input.targetNumber>1000||
  !Number.isInteger(input.shotNumber)||input.shotNumber<1||input.shotNumber>20||
  !["hit","miss","not_shot"].includes(input.result)||
  (input.result==="hit"&&(!hitZoneId||!UUID.test(hitZoneId)||!zoneCode))||
  (input.result!=="hit"&&(hitZoneId!==null||zoneCode!==null||isSpot))){
  throw new ArcherTrainingParticipantArrowServiceError("Invalid participant arrow impact");
 }
 const result=await client.rpc("save_my_archer_training_participant_arrow",{
  p_scorecard_id:input.scorecardId,p_target_number:input.targetNumber,p_target_id:input.targetId,
  p_target_component_id:input.targetComponentId??null,p_target_position_id:input.targetPositionId??null,
  p_shot_number:input.shotNumber,p_result:input.result,p_hit_zone_id:hitZoneId,p_zone_code:zoneCode,p_is_spot:isSpot,
 });
 if(result.error)throw new ArcherTrainingParticipantArrowServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingParticipantArrowServiceError("The participant arrow RPC did not return a valid UUID");
 return result.data;
}
