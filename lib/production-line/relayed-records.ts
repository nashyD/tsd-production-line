import {RuleError,nodes,nodeFor,versionFor,inputsNow,statusFor,checkApproval,setAside,LINE_LIMITS,type Line,type Version,type Decision,type Availability,type Node} from './model';
import {wordsFault} from './candidates';
import {wordsProblem,relayedBy} from './reopen';
import {placeAgain,recordedNow,changedBetween,sameBytes} from './keep-approvals';
import {STEP_ID_SHAPE,sourceMime,unsafeText} from './evidence';
// TWO REQUESTS A SESSION WRITES FOR ITSELF AND THE RELAY CARRIES (release B, the producers' fixes of 2026-10-22). Both are read by this one rule in the
// session's tool, the relay and the Site, so the three never disagree.
//
// SUPERSEDE. One commercial needed four rounds of offering a paid file and then withdrawing it, only so its job and charge were on record and its pass was free.
// A session records such a file here instead: the job that made it, the charge, the step it was bought for and the file's SHA-256, with its reason. The file
// is never placed, so nothing waits on him for it, and it never reaches his page as a version. The charge counts in spend and under his caps from the moment
// it is recorded, exactly as a placed file of that job would (spend.ts). It approves nothing and gives no spending authority.
//
// RESTORE. Once the owner asked in chat to keep two shots as they were, and one of them, a file he had approved himself, could not be offered
// again ("The owner already sent this exact file back"): it needed his tap. On his words in a session's own chat, that same file is placed again at the top
// of its step and his own earlier approval of those bytes is written on it again, every criterion with his own ticks, naming the decisions it comes from and
// quoting his words. Only a file he approved himself, on every criterion, with nothing beneath it changed since but files placed again as the same bytes; only
// at a clip, the music or the end card; never while the full cut is approved. He takes it back like any approval of his.
export const RELAYED_FORMAT='tsdpl-request.v1',RELAYED_ANSWER_FORMAT='tsdpl-relayed-answer.v1';
export const RELAYED_LIMITS={reason:300,superseded:300,per_hour:12} as const;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,SHA=/^[a-f0-9]{64}$/,ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(o:Record<string,unknown>,keys:readonly string[])=>Object.keys(o).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k));
const isTime=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
// The request IDs these are saved under: the commercial, the relay's mark (u to supersede, e to restore) and the request's own id.
export const supersedeEventId=(projectId:string,requestId:string)=>projectId+':r:u'+requestId;
export const restoreEventId=(projectId:string,requestId:string)=>projectId+':r:e'+requestId;

// SUPERSEDE
export type SupersedeJob={provider:string;account_ref:string;job_id:string;model:string;submitted_at:string;charge:{amount_minor:number;scale:number;unit:string}};
export type SupersedeFile={name:string;sha256:string;size:number};
export type Superseded={id:string;request_id:string;step:string;job:SupersedeJob;file:SupersedeFile;reason:string;by:string;at:string};
export type SupersedeAsk={project_id:string;event_id:string;request_id:string;step:unknown;job:unknown;file:unknown;reason:unknown};
// The job, the file and the reason, read strictly by the rule a candidate's job passes. Null problem when every part passes.
export function readSuperseded(step:unknown,job:unknown,file:unknown,reason:unknown):{step:string;job:SupersedeJob;file:SupersedeFile;reason:string}|{problem:string}{
 if(typeof step!=='string'||!STEP_ID_SHAPE.test(step))return {problem:'step: name the step the job was bought for'};
 if(!isObj(job)||!exact(job,['provider','account_ref','job_id','model','submitted_at','charge']))return {problem:'job: give provider, account_ref, job_id, model, submitted_at and charge, and nothing else'};
 if(typeof job.provider!=='string'||!/^[a-z0-9][a-z0-9._-]{1,59}$/.test(job.provider))return {problem:'job.provider: use a lowercase provider name'};
 if(typeof job.job_id!=='string'||!/^[A-Za-z0-9._:-]{1,160}$/.test(job.job_id)||unsafeText(job.job_id,160))return {problem:'job.job_id: use the provider\'s job id'};
 for(const [key,max] of [['account_ref',160],['model',120]] as const){const fault=wordsFault(job[key],max);if(fault)return {problem:'job.'+key+': '+fault};}
 if(!isTime(job.submitted_at))return {problem:'job.submitted_at: use an ISO time with its zone'};
 const c=job.charge;if(!isObj(c)||!exact(c,['amount_minor','scale','unit'])||typeof c.amount_minor!=='number'||!Number.isSafeInteger(c.amount_minor)||c.amount_minor<0||c.amount_minor>1e12||typeof c.scale!=='number'||!Number.isInteger(c.scale)||c.scale<0||c.scale>6||typeof c.unit!=='string'||!/^[A-Z][A-Z0-9_]{1,19}$/.test(c.unit))return {problem:'job.charge: give amount_minor, scale and unit, as an offer does'};
 if(!isObj(file)||!exact(file,['name','sha256','size']))return {problem:'file: give name, sha256 and size, and nothing else'};
 if(typeof file.name!=='string'||!sourceMime(file.name)||wordsFault(file.name,240)||/[\/\\]/.test(file.name))return {problem:'file.name: the file\'s own name, with the extension of an accepted type'};
 if(typeof file.sha256!=='string'||!SHA.test(file.sha256))return {problem:'file.sha256: the SHA-256 of the exact file'};
 if(typeof file.size!=='number'||!Number.isSafeInteger(file.size)||file.size<1||file.size>100*1024*1024)return {problem:'file.size: the size of the file in bytes, at most 100 MB'};
 const fault=wordsFault(reason,RELAYED_LIMITS.reason);if(fault)return {problem:'reason: '+fault};
 return {step,job:{provider:job.provider,account_ref:job.account_ref as string,job_id:job.job_id,model:job.model as string,submitted_at:job.submitted_at,charge:{amount_minor:c.amount_minor,scale:c.scale,unit:c.unit}},file:{name:file.name,sha256:file.sha256,size:file.size},reason:reason as string};
}
// The record one request makes, worked out on the line as it stands. Refused whole, and nothing is recorded, when any part does not pass.
export function supersedeRecord(line:Line,ask:SupersedeAsk,now:string):Superseded{
 if(typeof ask.request_id!=='string'||!UUID.test(ask.request_id))throw new RuleError(400,'Name the request by its own id');
 if(ask.project_id!==line.project_id||ask.event_id!==supersedeEventId(line.project_id,ask.request_id))throw new RuleError(400,'Use the request ID issued for this request of this commercial.');
 const read=readSuperseded(ask.step,ask.job,ask.file,ask.reason);if('problem' in read)throw new RuleError(400,read.problem+'. Nothing was recorded.');
 const node=nodes(line).find(n=>n.id===read.step);
 if(!node)throw new RuleError(422,'This commercial has no step '+read.step+'. Nothing was recorded.');
 if(node.role==='draft_cut'||node.role==='final')throw new RuleError(422,'A cut is put together locally and carries no provider job. Nothing was recorded.');
 const same=(provider:unknown,id:unknown)=>provider===read.job.provider&&id===read.job.job_id;
 if((line.superseded||[]).some(r=>same(r.job.provider,r.job.job_id)))throw new RuleError(409,'Job '+read.job.job_id+' is already recorded as superseded. Nothing was recorded twice.');
 const placed=line.versions.find(v=>{const job=(line.candidates?.[v.id] as {job?:{provider?:unknown;job_id?:unknown}|null}|undefined)?.job;return !!job&&same(job.provider,job.job_id);});
 if(placed)throw new RuleError(409,'A file of job '+read.job.job_id+' is on his page already ('+placed.node_id+' v'+placed.number+'), and its charge counts there. Withdraw it if it should not wait on him. Nothing was recorded.');
 if((line.superseded||[]).length>=RELAYED_LIMITS.superseded)throw new RuleError(422,'Archive review history with the producer before recording more superseded files. Nothing was recorded.');
 return {id:ask.event_id,request_id:ask.request_id,step:read.step,job:read.job,file:read.file,reason:read.reason,by:relayedBy(line.project_id),at:now};
}

// RESTORE
export const RESTORABLE_ROLES:readonly string[]=['clip','music','endcard'];
export type RestoreAsk={project_id:string;event_id:string;request_id:string;step:unknown;version_id:unknown;his_words:unknown;said_at:unknown};
export type RestoreOutcome={version:Version;from:Version;decision:Decision};
// His own approval of one version: his latest word on every criterion, read over his own decisions only. What a session relayed (a reopen on his chat words)
// and an approval restored before are passed over, so a file a session sent back on his words still reads as the file he approved, and nothing restored
// is ever restored from. Returns the decisions that carry it, or null.
export function ownApprovalOf(line:Line,node:Node,v:Version):Decision[]|null{
 const latest=new Map<string,Decision>();
 for(const d of line.decisions)if(d.version_id===v.id&&d.hash===v.hash&&!d.relayed&&!d.restored&&!setAside(d))for(const scope of d.scopes)latest.set(scope,d);
 if(!node.scopes.length||!node.scopes.every(scope=>latest.get(scope)?.decision==='approved'))return null;
 return [...new Set(node.scopes.map(scope=>latest.get(scope)!))];
}
export function restoreApproval(line:Line,available:Availability,ask:RestoreAsk,now:string,newId:()=>string):RestoreOutcome{
 if(typeof ask.request_id!=='string'||!UUID.test(ask.request_id))throw new RuleError(400,'Name the request by its own id');
 if(ask.project_id!==line.project_id||ask.event_id!==restoreEventId(line.project_id,ask.request_id))throw new RuleError(400,'Use the request ID issued for this request of this commercial.');
 const fault=wordsProblem(ask.his_words);if(fault)throw new RuleError(400,'his_words: '+fault);
 if(!isTime(ask.said_at)||!isTime(now))throw new RuleError(400,'said_at: use an ISO time with its zone');
 if(typeof ask.step!=='string'||!STEP_ID_SHAPE.test(ask.step)||typeof ask.version_id!=='string'||!ask.version_id||ask.version_id.length>120)throw new RuleError(400,'Name the step and the version to restore');
 const node=nodeFor(line,ask.step);
 if(!RESTORABLE_ROLES.includes(node.role))throw new RuleError(422,'An approval is restored on his word at a clip, the music or the end card only. He decides on '+node.title+' himself.');
 const cut=nodes(line).find(n=>n.role==='final');
 if(cut&&statusFor(line,cut.id,available).state==='approved')throw new RuleError(409,'The full cut is approved and rests on '+node.title+'. He sends it back himself, on the page.');
 const from=versionFor(line,ask.version_id);
 if(from.node_id!==node.id)throw new RuleError(409,'That version is not one of '+node.title+'.');
 const extras=line.candidates?.[from.id] as {beside?:unknown}|undefined;
 if(extras?.beside)throw new RuleError(409,node.title+' v'+from.number+' stood beside its step and was never the one he decided on.');
 const approving=ownApprovalOf(line,node,from);
 if(!approving)throw new RuleError(409,'He has not approved '+node.title+' v'+from.number+' himself on every criterion, so there is no approval of his to restore. He decides on it on the page.');
 // The file that stands there now holds those same bytes and reads approved: there is nothing to restore.
 const standing=line.versions.find(v=>v.id===line.current[node.id]&&v.node_id===node.id);
 if(standing&&standing.hash===from.hash&&statusFor(line,node.id,available).state==='approved')throw new RuleError(409,node.title+' v'+standing.number+(standing.id===from.id?'':' holds those same bytes and')+' stands approved already.');
 const was=recordedNow(line,from.input_versions),beneath=inputsNow(line,node,was),moved=changedBetween(was,beneath).filter(id=>!sameBytes(line,was,beneath,id));
 if(moved.length)throw new RuleError(409,'Something beneath '+node.title+' v'+from.number+' changed since he approved it ('+moved.join(', ')+'), so his approval does not carry over. He decides on it himself.');
 if(!available[from.asset_id])throw new RuleError(422,'The stored bytes of '+node.title+' v'+from.number+' are not verified, so nothing was restored.');
 if(line.versions.length+1>LINE_LIMITS.versions)throw new RuleError(422,'Archive review history with the producer before restoring: the record has no room for another version.');
 const by=relayedBy(line.project_id),said=Math.min(Date.parse(ask.said_at),Date.parse(now)),version=placeAgain(line,available,node,from,by,now,newId);
 const watched=approving.every(d=>d.watched_entire===true),heard=approving.every(d=>d.heard_audio===true);
 checkApproval(line,version,[...node.scopes],available,{watched_entire:watched,heard_audio:heard});
 const decision:Decision={id:ask.event_id,version_id:version.id,hash:version.hash,decision:'approved',scopes:[...node.scopes],note:'',actor:by,created_at:now,watched_entire:watched,heard_audio:heard,input_versions:{...version.input_versions},
  restored:{version_id:from.id,decision_ids:approving.map(d=>d.id),his_words:ask.his_words as string,said_at:new Date(said).toISOString(),by,request_id:ask.request_id}};
 line.decisions.push(decision);
 return {version,from,decision};
}

// THE ANSWER the relay writes beside a request of either kind, read strictly by the session's tool.
export type RelayedAnswer={format:typeof RELAYED_ANSWER_FORMAT;kind:'supersede'|'restore';request_id:string;answered_at:string;outcome:'recorded'|'refused';reason:string;result?:Record<string,unknown>};
export function readRelayedAnswer(raw:unknown,kind:'supersede'|'restore',requestId:string):RelayedAnswer|null{
 if(!isObj(raw)||raw.format!==RELAYED_ANSWER_FORMAT||raw.kind!==kind||raw.request_id!==requestId||!isTime(raw.answered_at)||(raw.outcome!=='recorded'&&raw.outcome!=='refused')||typeof raw.reason!=='string'||raw.reason.length>800)return null;
 if(raw.result!==undefined&&!isObj(raw.result))return null;
 return {format:RELAYED_ANSWER_FORMAT,kind,request_id:requestId,answered_at:raw.answered_at,outcome:raw.outcome,reason:raw.reason,...(isObj(raw.result)?{result:raw.result}:{})};
}

// THE REQUEST FILE a session's tool writes in its folder's requests, read strictly by the relay before anything is sent: exact keys, its own name, this
// commercial, and every part by the rules above. A file that does not read is answered as refused, and nothing is sent for it.
export type RelayedKind='supersede'|'restore';
export type SupersedeRequest={kind:'supersede';request_id:string;step:string;job:SupersedeJob;file:SupersedeFile;reason:string;created_at:string};
export type RestoreRequest={kind:'restore';request_id:string;step:string;version_id:string;his_words:string;said_at:string;created_at:string};
const SUPERSEDE_KEYS=['format','kind','request_id','project_id','step','job','file','reason','created_at','session'],RESTORE_KEYS=['format','kind','request_id','project_id','step','version_id','his_words','said_at','created_at','session'];
export function readRelayedRequest(raw:unknown,kind:RelayedKind,requestId:string,projectId:string):{request:SupersedeRequest|RestoreRequest}|{refuse:string}{
 if(!isObj(raw))return {refuse:'The request file is not a JSON object'};
 const keys=kind==='supersede'?SUPERSEDE_KEYS:RESTORE_KEYS,extra=Object.keys(raw).filter(k=>!keys.includes(k)),missing=keys.filter(k=>!Object.prototype.hasOwnProperty.call(raw,k));
 if(extra.length||missing.length)return {refuse:'The request '+(extra.length?'carries fields that are not part of it: '+extra.slice(0,6).join(', '):'is missing '+missing.join(', '))};
 if(raw.format!==RELAYED_FORMAT||raw.kind!==kind)return {refuse:'Unsupported request. This relay reads a '+RELAYED_FORMAT+' request of the kind '+kind};
 if(raw.request_id!==requestId||!UUID.test(requestId))return {refuse:'The request is not named for its own id'};
 if(raw.project_id!==projectId)return {refuse:'This request names another commercial. This folder is bound to '+projectId};
 if(!isTime(raw.created_at))return {refuse:'created_at is not an ISO time with its zone'};
 if(typeof raw.session!=='string'||wordsFault(raw.session,60))return {refuse:'session is not a plain label of at most 60 characters'};
 if(kind==='supersede'){const read=readSuperseded(raw.step,raw.job,raw.file,raw.reason);if('problem' in read)return {refuse:read.problem};return {request:{kind,request_id:requestId,step:read.step,job:read.job,file:read.file,reason:read.reason,created_at:raw.created_at}};}
 if(typeof raw.step!=='string'||!STEP_ID_SHAPE.test(raw.step))return {refuse:'step is not a step id'};
 if(typeof raw.version_id!=='string'||!/^[A-Za-z0-9-]{1,120}$/.test(raw.version_id))return {refuse:'version_id is not a version id'};
 const fault=wordsProblem(raw.his_words);if(fault)return {refuse:'his_words: '+fault};
 if(!isTime(raw.said_at))return {refuse:'said_at is not an ISO time with its zone'};
 return {request:{kind,request_id:requestId,step:raw.step,version_id:raw.version_id,his_words:raw.his_words as string,said_at:raw.said_at,created_at:raw.created_at}};
}
