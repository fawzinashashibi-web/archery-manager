export interface ArcherTrainingParticipantScorecard {
 id:string;session_id:string;participant_id:string;participant_first_name:string;participant_last_name:string;
 participant_is_visitor:boolean;course_id:string;course_name:string;course_order:number;
 status:"in_progress"|"completed";validated_target_count:number|null;target_count_validated_at:string|null;bow_type:"compound"|"recurve"|"longbow"|"historical_bow"|null;sight_used:boolean|null;equipment_confirmed_at:string|null;created_at:string;updated_at:string;
}
export interface ArcherTrainingParticipantScorecardRpcClient {
 rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>;
}
export class ArcherTrainingParticipantScorecardServiceError extends Error {
 readonly code?:string;
 constructor(message:string,code?:string){super(message);this.name="ArcherTrainingParticipantScorecardServiceError";this.code=code;}
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function record(value:unknown):value is Record<string,unknown>{return value!==null&&typeof value==="object"&&!Array.isArray(value);}
function parseScorecard(value:unknown):ArcherTrainingParticipantScorecard{
 if(!record(value)||typeof value.id!=="string"||!UUID.test(value.id)||
  typeof value.session_id!=="string"||!UUID.test(value.session_id)||
  typeof value.participant_id!=="string"||!UUID.test(value.participant_id)||
  typeof value.participant_first_name!=="string"||!value.participant_first_name.trim()||
  typeof value.participant_last_name!=="string"||!value.participant_last_name.trim()||
  typeof value.participant_is_visitor!=="boolean"||
  typeof value.course_id!=="string"||!UUID.test(value.course_id)||
  typeof value.course_name!=="string"||!Number.isInteger(value.course_order)||Number(value.course_order)<1||
  !["in_progress","completed"].includes(String(value.status))||
  !(value.validated_target_count===null||(Number.isInteger(value.validated_target_count)&&Number(value.validated_target_count)>=1&&Number(value.validated_target_count)<=1000))||!(value.target_count_validated_at===null||typeof value.target_count_validated_at==="string")||!(value.bow_type===null||["compound","recurve","longbow","historical_bow"].includes(String(value.bow_type)))||!(value.sight_used===null||typeof value.sight_used==="boolean")||!(value.equipment_confirmed_at===null||typeof value.equipment_confirmed_at==="string")||typeof value.created_at!=="string"||typeof value.updated_at!=="string"){
  throw new ArcherTrainingParticipantScorecardServiceError("The participant scorecard RPC returned an invalid score sheet");
 }
 return value as unknown as ArcherTrainingParticipantScorecard;
}
export async function listMyArcherTrainingParticipantScorecards(client:ArcherTrainingParticipantScorecardRpcClient,sessionId:string):Promise<ArcherTrainingParticipantScorecard[]>{
 if(!UUID.test(sessionId))throw new ArcherTrainingParticipantScorecardServiceError("Invalid training session identifier");
 const result=await client.rpc("get_my_archer_training_participant_scorecards",{p_session_id:sessionId});
 if(result.error)throw new ArcherTrainingParticipantScorecardServiceError(result.error.message,result.error.code);
 if(!Array.isArray(result.data))throw new ArcherTrainingParticipantScorecardServiceError("The participant scorecard RPC returned an invalid list");
 return result.data.map(parseScorecard);
}

export async function validateMyArcherTrainingParticipantScorecardTargetCount(
 client:ArcherTrainingParticipantScorecardRpcClient,input:{scorecardId:string;targetCount:number}
):Promise<{scorecardId:string;targetCount:number;validatedAt:string}>{
 if(!UUID.test(input.scorecardId)||!Number.isInteger(input.targetCount)||input.targetCount<1||input.targetCount>1000){
  throw new ArcherTrainingParticipantScorecardServiceError("The participant final target count must be between 1 and 1,000");
 }
 const result=await client.rpc("validate_my_archer_training_participant_scorecard_target_count",{
  p_scorecard_id:input.scorecardId,p_target_count:input.targetCount,
 });
 if(result.error)throw new ArcherTrainingParticipantScorecardServiceError(result.error.message,result.error.code);
 if(!record(result.data)||result.data.scorecard_id!==input.scorecardId||
  result.data.validated_target_count!==input.targetCount||typeof result.data.target_count_validated_at!=="string"){
  throw new ArcherTrainingParticipantScorecardServiceError("The participant target count validation returned an invalid result");
 }
 return {scorecardId:input.scorecardId,targetCount:input.targetCount,validatedAt:result.data.target_count_validated_at};
}

export async function saveMyArcherTrainingParticipantScorecardEquipment(
 client:ArcherTrainingParticipantScorecardRpcClient,
 input:{scorecardId:string;bowType:"compound"|"recurve"|"longbow"|"historical_bow"|null;sightUsed:boolean|null}
):Promise<string>{
 if(!UUID.test(input.scorecardId)||
  (input.bowType!==null&&!["compound","recurve","longbow","historical_bow"].includes(input.bowType))||
  (input.sightUsed!==null&&typeof input.sightUsed!=="boolean")){
  throw new ArcherTrainingParticipantScorecardServiceError("Invalid training scorecard equipment");
 }
 const result=await client.rpc("set_my_archer_training_participant_scorecard_equipment",{
  p_scorecard_id:input.scorecardId,p_bow_type:input.bowType,p_sight_used:input.sightUsed,
 });
 if(result.error)throw new ArcherTrainingParticipantScorecardServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!Number.isFinite(Date.parse(result.data))){
  throw new ArcherTrainingParticipantScorecardServiceError("The training equipment confirmation returned an invalid timestamp");
 }
 return result.data;
}
