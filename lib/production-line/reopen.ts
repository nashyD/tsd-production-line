import {RuleError,nodes,statusFor,activeSkip,setAside,undone,type Line,type Decision,type Availability} from './model';
import {standingOf} from './gate';
import {wordsFault} from './candidates';
// Reopen on the owner's word. When he asks in a session's own chat for a change that touches files on the page, that session may send those files back in
// his words and get on with the retake, and he taps nothing. What is written is a request for changes that says it was relayed: by which session, when he said
// it and under which request. It is never an approval, it is never shown as his tap, the full cut is never touched, and one tap of his undoes it.
// PURE: this file reads the line it is given and returns what to add. It writes nothing, opens no work and gives no spending authority: after a reopen the
// retake passes or fails the session's check by the ordinary rules, a hold and a spending cap included.
export const REOPEN_LIMITS={steps:12,per_hour:8,words_min:5,words_max:500} as const;
export const REOPEN_OFF='Reopening on the owner\'s word is switched off';
export const REOPEN_FORMAT='tsdpl-request.v1',REOPEN_ANSWER_FORMAT='tsdpl-reopen-answer.v1';
// The saved receipt carries the decision's gate identity and commit revision. It survives a lost gate write and an Undo before the relay recovers.
// Optional on older receipts; it changes no gate field and can only help the tool notice a stop, never grant a pass.
export type ReopenSaved={project_id:string;version_id:string;at:string;scopes:string[];note:string;revision:number};
export type ReopenOutcome={step:string;outcome:'reopened'|'already_open'|'refused';reason:string;saved?:ReopenSaved};
export const savedReopen=(projectId:string,revision:number,d:Decision):ReopenSaved=>({project_id:projectId,version_id:d.version_id,at:d.created_at,scopes:[...d.scopes],note:d.note,revision});
export function readReopenSaved(raw:unknown,projectId?:string):ReopenSaved|null{
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const value=raw as Record<string,unknown>,keys=['project_id','version_id','at','scopes','note','revision'];
 if(Object.keys(value).length!==keys.length||keys.some(key=>!Object.prototype.hasOwnProperty.call(value,key)))return null;
 const {project_id,version_id,at,scopes,note,revision}=value;
 if(typeof project_id!=='string'||!/^[a-z0-9][a-z0-9-]{0,99}$/.test(project_id)||(projectId!==undefined&&project_id!==projectId))return null;
 if(typeof version_id!=='string'||!/^[A-Za-z0-9-]{1,120}$/.test(version_id)||!isTime(at))return null;
 if(!Array.isArray(scopes)||!scopes.length||scopes.length>60||scopes.some(scope=>typeof scope!=='string'||!/^[a-z][a-z0-9_]{0,39}$/.test(scope))||new Set(scopes).size!==scopes.length)return null;
 if(typeof note!=='string'||wordsProblem(note)||typeof revision!=='number'||!Number.isSafeInteger(revision)||revision<1)return null;
 return {project_id,version_id,at,scopes:[...scopes],note,revision};
}
export type ReopenAsk={project_id:string;event_id:string;request_id:string;steps:string[];his_words:string;said_at:string};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,STEP=/^(?:script|scene|voice|animatic|music|endcard|draft_cut|final|[A-Za-z0-9-]{1,100}:(?:frame|reference|clip))$/;
// The one request ID a reopen request can be saved under: the commercial, the relay's mark and the request's own id. The same request is therefore the same
// save however often it is sent, and no second ID can carry it.
export const reopenEventId=(projectId:string,requestId:string)=>projectId+':r:o'+requestId;
// Who a relayed decision is recorded under: the session of this commercial, never an account.
export const relayedBy=(projectId:string)=>'session:'+projectId;
// His words as a session may quote them: one plain line, by the rule a candidate's own words pass.
export const wordsProblem=(words:unknown):string|null=>wordsFault(words,REOPEN_LIMITS.words_max,REOPEN_LIMITS.words_min);
const isTime=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
// What one request does, worked out on the line as it stands and returned for one save. Each step is judged by itself, on its current version:
// refused when the commercial has no such step, at the full cut, where no file stands, where its session withdrew the file, at a step he marked as not
// reviewed here, where the file's bytes are not stored, since no decision is ever recorded on a file that cannot be opened, and at every step beneath a
// full cut he approved. Already open when he has sent that version back, or approved it and then held it with a must-fix note. Refused again when the file
// arrived after he said the words, when he has decided on it himself since, and when he undid a reopen of it on the same words or after he said these.
// Otherwise one request for changes is returned for it, over the step's own criteria, with his words as its note.
// The whole request is refused, and nothing is returned, when reopening is switched off, when it names too many steps or one twice, when the words do not
// pass the rule for plain words, and when its ID is not the one this request has.
export function reopenRequest(line:Line,available:Availability,ask:ReopenAsk,now:string,allowed:boolean):{outcomes:ReopenOutcome[];decisions:Decision[]}{
 if(!allowed)throw new RuleError(423,REOPEN_OFF);
 if(typeof ask.request_id!=='string'||!UUID.test(ask.request_id))throw new RuleError(400,'Name the reopen request by its own id');
 if(ask.project_id!==line.project_id||ask.event_id!==reopenEventId(line.project_id,ask.request_id))throw new RuleError(400,'Use the request ID issued for this reopen request of this commercial.');
 if(!Array.isArray(ask.steps)||!ask.steps.length||ask.steps.some(step=>typeof step!=='string'||!STEP.test(step)))throw new RuleError(400,'Name the steps to reopen, each by its step id');
 if(ask.steps.length>REOPEN_LIMITS.steps)throw new RuleError(422,'One request reopens at most '+REOPEN_LIMITS.steps+' steps. Nothing was reopened.');
 if(new Set(ask.steps).size!==ask.steps.length)throw new RuleError(400,'Name each step once');
 const fault=wordsProblem(ask.his_words);if(fault)throw new RuleError(400,'his_words: '+fault);
 if(!isTime(ask.said_at)||!isTime(now))throw new RuleError(400,'said_at: use an ISO time with its zone');
 // He cannot have said it after it was relayed, whatever the clock of the Mac says.
 const said=Math.min(Date.parse(ask.said_at),Date.parse(now)),said_at=new Date(said).toISOString(),by=relayedBy(line.project_id),all=nodes(line),outcomes:ReopenOutcome[]=[],decisions:Decision[]=[];
 // A full cut he approved rests on every step beneath it. Sending one of them back would take the full cut out of approved, and its private release out of
 // reach, with no tap of his, so while the full cut reads approved none of them is sent back here. The steps are found by walking up from the full cut.
 const beneath=new Set<string>(),cut=all.find(n=>n.role==='final');
 if(cut&&statusFor(line,cut.id,available).state==='approved'){const climb=(ids:string[])=>{for(const dep of ids)if(!beneath.has(dep)){beneath.add(dep);climb(all.find(n=>n.id===dep)?.depends_on||[]);}};climb(cut.depends_on);}
 ask.steps.forEach((id,index)=>{
  const out=(outcome:ReopenOutcome['outcome'],reason:string)=>{outcomes.push({step:id,outcome,reason});};
  const node=all.find(n=>n.id===id);if(!node)return out('refused','This commercial has no step with that id');
  if(node.role==='final')return out('refused','The full cut is never sent back this way. He requests changes on it himself, on the page');
  const version=Object.prototype.hasOwnProperty.call(line.current,id)?line.versions.find(v=>v.id===line.current[id]&&v.node_id===id):undefined;
  if(!version)return out('refused','This step holds no file, so there is nothing to send back');
  if(beneath.has(id))return out('refused','The full cut is approved and rests on this step. He sends it back himself, on the page');
  const standing=standingOf(line,node,version.id);if(!standing)return out('refused','The file at this step could not be read, so nothing was sent back');
  if(standing.withdrawn&&!standing.approved)return out('refused','The session withdrew the file at this step, so there is nothing to send back');
  if(activeSkip(line,id))return out('refused','He marked this step as not reviewed here, and no file is taken there until he withdraws the mark');
  if(available[version.asset_id]!==true)return out('refused','The file at this step is not stored yet, so no decision can be recorded on it');
  if(standing.rejected)return out('already_open','He already sent v'+version.number+' back, so the step takes a retake as its own check says');
  // A file he approved and then put a must-fix note on is held by that note: a retake is taken there already, and resolving the note makes it approved
  // again, which a second send-back laid over it would prevent. A file that still waits on him under such a note takes no retake until it is sent back.
  if(standing.approved&&line.notes.some(n=>n.node_id===id&&n.blocking&&!n.resolved_at))return out('already_open','His must-fix note already holds v'+version.number+' back, so the step takes a retake as its own check says');
  // His words are about what stood when he said them, and what he did afterwards is his later word. A file that arrived after he spoke is another file,
  // and a decision of his own on this file after he spoke stands: an approval, a request for changes or an approval taken back. A time that cannot be read
  // counts as later, so the step is refused.
  if(!(Date.parse(version.created_at)<=said))return out('refused','v'+version.number+' arrived after he said this, so his words were about another file. Ask him again');
  if(line.decisions.some(d=>d.version_id===version.id&&d.hash===version.hash&&!d.relayed&&!(Date.parse(d.created_at)<=said)))return out('refused','He decided on v'+version.number+' himself after he said this, so his own decision stands. Ask him again');
  // His undo holds. A reopen of this file that he undid is never repeated on the same words, however often a session asks, and words he said before he
  // tapped Undo do not outlast it either. Words he says afterwards are a new instruction.
  const undid=line.decisions.filter(d=>d.version_id===version.id&&d.hash===version.hash&&undone(d));
  if(undid.some(d=>d.note===ask.his_words))return out('refused','He undid a reopen of v'+version.number+' on these words. Ask him again before it is sent back a second time');
  if(undid.some(d=>!(Date.parse(d.undone_at||'')<=said)))return out('refused','He undid a reopen of v'+version.number+' after he said this, so his undo stands. Ask him again');
  decisions.push({id:ask.event_id+'.'+(index+1),version_id:version.id,hash:version.hash,decision:'changes_requested',scopes:[...node.scopes],note:ask.his_words,actor:by,created_at:now,watched_entire:false,heard_audio:false,input_versions:{...version.input_versions},relayed:{by,said_at,request_id:ask.request_id}});
  out('reopened','v'+version.number+' is sent back in his words');
 });
 return {outcomes,decisions};
}
// His one tap that undoes a relayed decision. It is allowed while that decision is the newest that stands on its version and that version is still the
// current one of its step. The decision is stamped and kept: every reader passes over it from then on, so the step reads exactly as it did before.
export function undoReopen(line:Line,decisionId:unknown,actor:string,now:string):Decision{
 const decision=typeof decisionId==='string'?line.decisions.find(d=>d.id===decisionId):undefined;if(!decision)throw new RuleError(404,'That decision was not found in this commercial.');
 if(!decision.relayed||decision.decision!=='changes_requested')throw new RuleError(422,'Only a step a session sent back on your word in chat is undone this way.');
 if(setAside(decision))throw new RuleError(409,'That was already undone, and the step reads as it did before.');
 const version=line.versions.find(v=>v.id===decision.version_id);
 if(!version||line.current[version.node_id]!==version.id)throw new RuleError(409,'A newer version is already here');
 if(line.decisions.filter(d=>d.version_id===version.id&&d.hash===version.hash&&!setAside(d)).at(-1)!==decision)throw new RuleError(409,'You have decided on this version since, so there is nothing left to undo.');
 decision.undone_at=now;decision.undone_by=actor;return decision;
}
