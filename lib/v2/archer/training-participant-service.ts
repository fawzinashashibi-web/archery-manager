export type ArcherTrainingParticipantStatus = "present" | "withdrawn" | "completed";
export interface ArcherTrainingParticipant {
 id:string;session_id:string;archer_account_id:string|null;first_name:string;last_name:string;
 is_visitor:boolean;status:ArcherTrainingParticipantStatus;created_at:string;updated_at:string;
}
export interface ArcherTrainingParticipantRpcClient {
 rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>;
}
export class ArcherTrainingParticipantServiceError extends Error {
 readonly code?:string;
 constructor(message:string,code?:string){super(message);this.name="ArcherTrainingParticipantServiceError";this.code=code;}
}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isRecord(value:unknown):value is Record<string,unknown>{return value!==null&&typeof value==="object"&&!Array.isArray(value);}
function parseParticipant(value:unknown):ArcherTrainingParticipant{
 if(!isRecord(value)||typeof value.id!=="string"||!UUID.test(value.id)||
  typeof value.session_id!=="string"||!UUID.test(value.session_id)||
  !(value.archer_account_id===null||(typeof value.archer_account_id==="string"&&UUID.test(value.archer_account_id)))||
  typeof value.first_name!=="string"||!value.first_name.trim()||value.first_name.length>100||
  typeof value.last_name!=="string"||!value.last_name.trim()||value.last_name.length>100||
  typeof value.is_visitor!=="boolean"||
  (value.is_visitor?(value.archer_account_id!==null):(value.archer_account_id===null))||
  !["present","withdrawn","completed"].includes(String(value.status))||
  typeof value.created_at!=="string"||typeof value.updated_at!=="string"){
  throw new ArcherTrainingParticipantServiceError("The training participant RPC returned an invalid participant");
 }
 return value as unknown as ArcherTrainingParticipant;
}
export async function listMyArcherTrainingParticipants(client:ArcherTrainingParticipantRpcClient,sessionId:string):Promise<ArcherTrainingParticipant[]>{
 if(!UUID.test(sessionId))throw new ArcherTrainingParticipantServiceError("Invalid training session identifier");
 const result=await client.rpc("get_my_archer_training_participants",{p_session_id:sessionId});
 if(result.error)throw new ArcherTrainingParticipantServiceError(result.error.message,result.error.code);
 if(!Array.isArray(result.data))throw new ArcherTrainingParticipantServiceError("The training participant RPC returned an invalid list");
 return result.data.map(parseParticipant);
}
export async function addMyArcherTrainingParticipantByEmail(client:ArcherTrainingParticipantRpcClient,input:{sessionId:string;email:string}):Promise<string>{
 const email=input.email.trim().toLowerCase();
 if(!UUID.test(input.sessionId)||email.length<5||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
  throw new ArcherTrainingParticipantServiceError("A valid session and Archer account email are required");
 const result=await client.rpc("add_my_archer_training_participant_by_email",{p_session_id:input.sessionId,p_email:email});
 if(result.error)throw new ArcherTrainingParticipantServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingParticipantServiceError("The add Archer RPC did not return a valid UUID");
 return result.data;
}
export async function addMyArcherTrainingVisitor(client:ArcherTrainingParticipantRpcClient,input:{sessionId:string;firstName:string;lastName:string}):Promise<string>{
 const firstName=input.firstName.trim(),lastName=input.lastName.trim();
 if(!UUID.test(input.sessionId)||firstName.length<1||firstName.length>100||lastName.length<1||lastName.length>100)
  throw new ArcherTrainingParticipantServiceError("A valid session and visitor identity are required");
 const result=await client.rpc("add_my_archer_training_visitor",{p_session_id:input.sessionId,p_first_name:firstName,p_last_name:lastName});
 if(result.error)throw new ArcherTrainingParticipantServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingParticipantServiceError("The add visitor RPC did not return a valid UUID");
 return result.data;
}
export async function removeMyArcherTrainingParticipant(client:ArcherTrainingParticipantRpcClient,participantId:string):Promise<void>{
 if(!UUID.test(participantId))throw new ArcherTrainingParticipantServiceError("Invalid participant identifier");
 const result=await client.rpc("remove_my_archer_training_participant",{p_participant_id:participantId});
 if(result.error)throw new ArcherTrainingParticipantServiceError(result.error.message,result.error.code);
}

export async function updateMyArcherTrainingParticipantStatus(
 client:ArcherTrainingParticipantRpcClient,
 input:{participantId:string;status:ArcherTrainingParticipantStatus},
):Promise<void>{
 if(!UUID.test(input.participantId)||!["present","withdrawn","completed"].includes(input.status))
  throw new ArcherTrainingParticipantServiceError("Invalid training participant status");
 const result=await client.rpc("update_my_archer_training_participant_status",{
  p_participant_id:input.participantId,p_status:input.status,
 });
 if(result.error)throw new ArcherTrainingParticipantServiceError(result.error.message,result.error.code);
}

export async function ensureMyArcherTrainingSelfParticipant(client:ArcherTrainingParticipantRpcClient,sessionId:string):Promise<string>{
 if(!UUID.test(sessionId))throw new ArcherTrainingParticipantServiceError("Invalid training session identifier");
 const result=await client.rpc("ensure_my_archer_training_self_participant",{p_session_id:sessionId});
 if(result.error)throw new ArcherTrainingParticipantServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingParticipantServiceError("The self participant RPC did not return a valid UUID");
 return result.data;
}

export interface ArcherTrainingCandidate {account_id:string;first_name:string;last_name:string;}
export async function searchMyArcherTrainingCandidates(client:ArcherTrainingParticipantRpcClient,input:{sessionId:string;query:string}):Promise<ArcherTrainingCandidate[]>{
 const query=input.query.trim();
 if(!UUID.test(input.sessionId)||query.length<2||query.length>100)return [];
 const result=await client.rpc("search_my_archer_training_candidates",{p_session_id:input.sessionId,p_query:query});
 if(result.error)throw new ArcherTrainingParticipantServiceError(result.error.message,result.error.code);
 if(!Array.isArray(result.data))throw new ArcherTrainingParticipantServiceError("The Archer search returned an invalid list");
 return result.data.map((item)=>{if(!isRecord(item)||typeof item.account_id!=="string"||!UUID.test(item.account_id)||typeof item.first_name!=="string"||typeof item.last_name!=="string")throw new ArcherTrainingParticipantServiceError("The Archer search returned an invalid candidate");return item as unknown as ArcherTrainingCandidate;});
}
export async function addMyArcherTrainingParticipantByAccount(client:ArcherTrainingParticipantRpcClient,input:{sessionId:string;archerAccountId:string}):Promise<string>{
 if(!UUID.test(input.sessionId)||!UUID.test(input.archerAccountId))throw new ArcherTrainingParticipantServiceError("Invalid Archer participant selection");
 const result=await client.rpc("add_my_archer_training_participant_by_account",{p_session_id:input.sessionId,p_archer_account_id:input.archerAccountId});
 if(result.error)throw new ArcherTrainingParticipantServiceError(result.error.message,result.error.code);
 if(typeof result.data!=="string"||!UUID.test(result.data))throw new ArcherTrainingParticipantServiceError("The add Archer RPC did not return a valid UUID");
 return result.data;
}
