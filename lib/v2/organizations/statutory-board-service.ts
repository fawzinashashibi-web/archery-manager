import {validateStatutoryBoardComposition,type StatutoryBoardComposition} from "@/lib/v2/organizations/statutory-board";
export interface StatutoryBoardRpcClient{rpc(name:string,args?:Record<string,unknown>):PromiseLike<{data:unknown;error:{message:string;code?:string}|null}>}
export class StatutoryBoardServiceError extends Error{readonly code?:string;constructor(message:string,code?:string){super(message);this.name="StatutoryBoardServiceError";this.code=code;}}
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isRecord(v:unknown):v is Record<string,unknown>{return v!==null&&typeof v==="object"&&!Array.isArray(v)}
async function rpc(c:StatutoryBoardRpcClient,n:string,a:Record<string,unknown>){const r=await c.rpc(n,a);if(r.error)throw new StatutoryBoardServiceError(r.error.message,r.error.code);return r.data}
export interface StatutoryBoardData{organizationId:string;displayName:string;version:number;composition:StatutoryBoardComposition;eligibleMembers:{accountId:string}[]}
export async function getStatutoryBoardComposition(c:StatutoryBoardRpcClient,organizationId:string):Promise<StatutoryBoardData>{
 if(!UUID.test(organizationId))throw new StatutoryBoardServiceError("Identifiant d’Organisation invalide.");
 const r=await rpc(c,"get_organization_statutory_board_composition",{p_organization_id:organizationId});
 if(!isRecord(r)||r.organization_id!==organizationId||typeof r.display_name!=="string"||!Number.isInteger(r.version)||!Array.isArray(r.eligible_members))throw new StatutoryBoardServiceError("Réponse de composition statutaire invalide.");
 try{validateStatutoryBoardComposition(r.composition)}catch(e){throw new StatutoryBoardServiceError(e instanceof Error?e.message:"Composition invalide.");}
 const eligibleMembers=r.eligible_members.map((accountId)=>{if(typeof accountId!=="string"||!UUID.test(accountId))throw new StatutoryBoardServiceError("Liste des membres actifs invalide.");return{accountId};});
 return{organizationId,displayName:r.display_name,version:r.version as number,composition:r.composition,eligibleMembers};
}
export async function saveStatutoryBoardComposition(c:StatutoryBoardRpcClient,i:{organizationId:string;composition:StatutoryBoardComposition;expectedVersion:number}):Promise<number>{
 if(!UUID.test(i.organizationId)||!Number.isInteger(i.expectedVersion)||i.expectedVersion<0)throw new StatutoryBoardServiceError("Informations de sauvegarde invalides.");
 try{validateStatutoryBoardComposition(i.composition)}catch(e){throw new StatutoryBoardServiceError(e instanceof Error?e.message:"Composition invalide.");}
 const r=await rpc(c,"save_organization_statutory_board_composition",{p_organization_id:i.organizationId,p_composition:i.composition,p_expected_version:i.expectedVersion});
 if(!Number.isInteger(r)||(r as number)<1)throw new StatutoryBoardServiceError("Version de sauvegarde invalide.");return r as number;
}

export interface StatutoryBoardHistoryEntry{version:number;changedAt:string;officeCount:number}
export async function getStatutoryBoardCompositionHistory(c:StatutoryBoardRpcClient,organizationId:string):Promise<StatutoryBoardHistoryEntry[]>{
 if(!UUID.test(organizationId))throw new StatutoryBoardServiceError("Identifiant d’Organisation invalide.");
 const r=await rpc(c,"get_organization_statutory_board_composition_history",{p_organization_id:organizationId});
 if(!Array.isArray(r))throw new StatutoryBoardServiceError("Historique de composition invalide.");
 return r.map((entry)=>{if(!isRecord(entry)||!Number.isInteger(entry.version)||(entry.version as number)<1||typeof entry.changed_at!=="string"||!Number.isFinite(Date.parse(entry.changed_at))||!Number.isInteger(entry.office_count)||(entry.office_count as number)<1||(entry.office_count as number)>40)throw new StatutoryBoardServiceError("Entrée d’historique invalide.");return{version:entry.version as number,changedAt:entry.changed_at,officeCount:entry.office_count as number};});
}
