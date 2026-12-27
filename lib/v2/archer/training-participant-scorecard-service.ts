export interface ArcherTrainingParticipantScorecard {
 id:string;session_id:string;participant_id:string;participant_first_name:string;participant_last_name:string;
 participant_is_visitor:boolean;course_id:string;course_name:string;course_order:number;
 status:"in_progress"|"completed";created_at:string;updated_at:string;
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
  typeof value.created_at!=="string"||typeof value.updated_at!=="string"){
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
