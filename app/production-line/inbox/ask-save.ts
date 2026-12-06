import {pendingKey,readPointers,writePointer,removePointer,pointerFor,unsavedReply,savedReply,refusedFrom,type Refused,type SaveRequest} from '../../../lib/production-line/pending-save';
import {newEventId} from '../../../lib/production-line/rollout';
// Called only by an owner's tap. Besides answering or dismissing a question, it carries his move of a commercial to Frames, and his keeping of approvals
// across a new voice, each at the revision the home page read.
// Called only by an owner's tap. A durable pointer is shared with the review page, which can recover an uncertain result after a reload.
// No answer text, credentials or request body is persisted. A second click cannot submit while any earlier save for this commercial is unresolved.
type StorageLike=Pick<Storage,'length'|'key'|'getItem'|'setItem'|'removeItem'>;
type Answer={status:number;json:unknown};
type IO={post:(request:SaveRequest)=>Promise<Answer>;receipt:(eventId:string)=>Promise<unknown>};
export type AskSave={kind:'saved';body:unknown}|{kind:'refused';refused:Refused}|{kind:'unconfirmed';text:string};
export async function saveInboxAsk(storage:StorageLike,viewerId:string,projectId:string,payload:Record<string,unknown>,io:IO):Promise<AskSave>{
 const key=pendingKey(viewerId,projectId);
 const move=payload.action==='move_to_frames'&&Number.isSafeInteger(payload.expected_revision)&&(payload.expected_revision as number)>=0;
 const keep=payload.action==='keep_approvals'&&Number.isSafeInteger(payload.expected_revision)&&(payload.expected_revision as number)>=0&&Array.isArray(payload.steps)&&payload.steps.length>0&&payload.steps.length<=120&&payload.steps.every(item=>!!item&&typeof (item as {step?:unknown}).step==='string'&&typeof (item as {version_id?:unknown}).version_id==='string');
 if(!move&&!keep&&(!['answer_ask','dismiss_ask'].includes(String(payload.action))||typeof payload.ask_id!=='string'||!payload.ask_id||(payload.action==='answer_ask'&&!['a','b','c'].includes(String(payload.choice)))))return {kind:'unconfirmed',text:'This question cannot be sent. Open the commercial to check it.'};
 let eventId='';
 try{
  if(readPointers(storage,key,projectId).length)return {kind:'unconfirmed',text:'An earlier save needs its result checked. Open this commercial to recover it.'};
  const request:SaveRequest=move?{action:'move_to_frames',project_id:projectId,mode:'pilot',expected_revision:payload.expected_revision as number,event_id:newEventId(projectId)}:keep?{action:'keep_approvals',project_id:projectId,mode:'pilot',expected_revision:payload.expected_revision as number,event_id:newEventId(projectId),steps:(payload.steps as {step:string;version_id:string}[]).map(item=>({step:item.step,version_id:item.version_id}))}:{action:String(payload.action),ask_id:payload.ask_id,...(payload.action==='answer_ask'?{choice:payload.choice}:{}),project_id:projectId,mode:'pilot',expected_revision:0,event_id:newEventId(projectId)};
  eventId=request.event_id;writePointer(storage,key,pointerFor(request,new Date().toISOString()),projectId);
  const out=await io.post(request),unsaved=await unsavedReply(out.status,out.json,eventId,()=>io.receipt(eventId));
  if(unsaved){removePointer(storage,key,eventId);return {kind:'refused',refused:refusedFrom(request,unsaved.sentence)};}
  if(out.status>=200&&out.status<300&&savedReply(request,out.json,viewerId,'pilot')==='saved'){removePointer(storage,key,eventId);return {kind:'saved',body:out.json};}
 }catch{/* The pointer remains: a timeout, lost reply or unreadable marker is never a second action. */}
 if(eventId){try{const receipt=await io.receipt(eventId) as {event_id?:unknown;status?:unknown};if(receipt?.event_id===eventId&&receipt.status==='committed'){removePointer(storage,key,eventId);return {kind:'saved',body:null};}}catch{/* Recovery is offered below. */}}
 return {kind:'unconfirmed',text:'Your answer is not confirmed yet. Open this commercial to check its saved result. Nothing will be submitted again automatically.'};
}
