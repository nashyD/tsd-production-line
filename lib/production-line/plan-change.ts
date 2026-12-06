import {RuleError,nodes,statusFor,framesOn,oneAnimatic,type Line,type Availability} from './model';
import {wordsFault} from './candidates';
import {wordsProblem,relayedBy} from './reopen';
import {plainText} from './gate';
// THE SHOT LIST ON THE OWNER'S WORD. When he asks in a session's own chat to add, remove or rename a shot, that session changes the
// shot list in his words and he taps nothing. The change is recorded as relayed from chat by the session of this commercial, with his words, when he said
// them and what it set aside, and one tap of his undoes it. It is never an approval and never shown as his tap, it gives no spending authority, and a
// removed shot's files and history stay stored.
// PURE: this file reads the line it is given and returns what to change. The Site applies it in one save.
export const PLAN_LIMITS={ops:12,per_hour:6,shots:40,title:160,changes:50} as const;
export const PLAN_OFF='Changing the shot list on the owner\'s word is switched off';
export const PLAN_FORMAT='tsdpl-request.v1',PLAN_ANSWER_FORMAT='tsdpl-plan-answer.v1';
// One change to the shot list. add puts a new shot after the one named, or first when after is null. remove takes a shot off the plan with its still and
// clip steps. rename changes what a shot is called; its id, files and history stay. insert puts a new shot inside the cut
// right after the shot named, as a cutaway or an insert: it changes the cut, never the story the scene and the animatic were approved on, so it keeps the
// plan number they name and none of his approvals of them, or of the stills and clips beneath them, waits on him again.
export type PlanOp={op:'add';shot_id:string;title:string;after:string|null}|{op:'insert';shot_id:string;title:string;after:string}|{op:'remove';shot_id:string}|{op:'rename';shot_id:string;title:string};
export type PlanShot={id:string;title:string};
// What a removal sets aside, step by step: the version standing there, how it read, and whether any version there was bought with a provider job.
export type SetAsideStep={step:string;state:string;version:number|null;paid:boolean};
export type SetAside={shot_id:string;title:string;steps:SetAsideStep[]};
// tapped is set on a change he made himself with one tap on the Frames strip: by is then his own id, there are no words of his to quote, and nothing
// about it is shown as relayed. A change a session relayed carries no such key.
export type PlanChange={id:string;request_id:string;ops:PlanOp[];his_words:string;said_at:string;by:string;at:string;
 before:{shots:PlanShot[];plan_version:number};after:{shots:PlanShot[];plan_version:number};set_aside:SetAside[];waits_again:string[];undone_at?:string;undone_by?:string;tapped?:true};
// confirm_reset is the session's word that he wants the change even though approvals of his would wait on him again. Without it such a change is refused
// and the refusal names each approval it would set waiting (adding one shot once set every approval of a commercial waiting).
export type PlanAsk={project_id:string;event_id:string;request_id:string;ops:unknown;his_words:string;said_at:string;confirm_reset?:boolean};
export type PlanOutcome={op:PlanOp['op'];shot_id:string;outcome:'done'|'refused';reason:string};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
export const SHOT_ID=/^[a-zA-Z0-9-]{1,100}$/;
const isTime=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
const isObj=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const exact=(o:Record<string,unknown>,keys:string[])=>Object.keys(o).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(o,k));
// The one request ID a shot-list change can be saved under: the commercial, the relay's mark n and the request's own id.
export const planEventId=(projectId:string,requestId:string)=>projectId+':r:n'+requestId;
// A shot's name as a session may write it: one plain line, by the rule a candidate's own words pass.
export const titleProblem=(title:unknown):string|null=>wordsFault(title,PLAN_LIMITS.title,1);
// The changes of one request, read strictly: 1 to 12, each with exactly its own fields. Shared by the session's tool, the relay and the Site.
export function readPlanOps(raw:unknown):{ops:PlanOp[]}|{problem:string}{
 if(!Array.isArray(raw)||!raw.length)return {problem:'Name at least one change to the shot list'};
 if(raw.length>PLAN_LIMITS.ops)return {problem:'One request changes the shot list at most '+PLAN_LIMITS.ops+' times'};
 const ops:PlanOp[]=[];
 for(const [i,item] of raw.entries()){
  const at='Change '+(i+1)+': ';
  if(!isObj(item)||typeof item.op!=='string')return {problem:at+'it is not a change to the shot list'};
  if(typeof item.shot_id!=='string'||!SHOT_ID.test(item.shot_id))return {problem:at+'name the shot by its id: letters, digits and hyphens, up to 100'};
  if(item.op==='add'){
   if(!exact(item,['op','shot_id','title','after']))return {problem:at+'an addition carries op, shot_id, title and after, and nothing else'};
   const fault=titleProblem(item.title);if(fault)return {problem:at+'title: '+fault};
   if(item.after!==null&&(typeof item.after!=='string'||!SHOT_ID.test(item.after)))return {problem:at+'after is the id of the shot it follows, or null to put it first'};
   ops.push({op:'add',shot_id:item.shot_id,title:item.title as string,after:item.after as string|null});
  }else if(item.op==='insert'){
   if(!exact(item,['op','shot_id','title','after']))return {problem:at+'an insert carries op, shot_id, title and after, and nothing else'};
   const fault=titleProblem(item.title);if(fault)return {problem:at+'title: '+fault};
   if(typeof item.after!=='string'||!SHOT_ID.test(item.after))return {problem:at+'after is the id of the shot the insert goes inside, right after it'};
   ops.push({op:'insert',shot_id:item.shot_id,title:item.title as string,after:item.after});
  }else if(item.op==='remove'){
   if(!exact(item,['op','shot_id']))return {problem:at+'a removal carries op and shot_id, and nothing else'};
   ops.push({op:'remove',shot_id:item.shot_id});
  }else if(item.op==='rename'){
   if(!exact(item,['op','shot_id','title']))return {problem:at+'a rename carries op, shot_id and title, and nothing else'};
   const fault=titleProblem(item.title);if(fault)return {problem:at+'title: '+fault};
   ops.push({op:'rename',shot_id:item.shot_id,title:item.title as string});
  }else return {problem:at+'use add, insert, remove or rename'};
 }
 return {ops};
}
// The plan number the next change takes. A number is never used for two shot lists, even after an Undo has put an earlier number back, because the
// scene, the animatic and the full cut name the plan they were approved on by its number.
export function nextPlanVersion(line:Pick<Line,'plan_version'>&{plan_changes?:PlanChange[]}):number{
 return Math.max(line.plan_version,...(line.plan_changes||[]).map(c=>c.after.plan_version))+1;
}
// Only inserts keep the plan number: the scene and the animatic were approved on the story, and an insert inside a shot leaves the story as it was.
export const keepsPlan=(ops:readonly PlanOp[])=>ops.length>0&&ops.every(op=>op.op==='insert');
// The words a change that would set approvals waiting is refused with, naming each of them. Shared by the Site and the session's own tool.
export const resetWords=(titles:readonly string[])=>'This would set '+titles.length+(titles.length===1?' approval':' approvals')+' of his waiting again: '+titles.slice(0,8).join(', ')+(titles.length>8?' and '+(titles.length-8)+' more':'')+'. Nothing was changed. If he wants that, send it again with --confirm-reset. To put a shot inside another one without it, use plan insert';
const shotsOf=(line:Line):PlanShot[]=>line.shots.map(s=>({id:s.id,title:s.title}));
// Whether any version at a step was bought with a provider job of its own.
const paidAt=(line:Line,step:string)=>line.versions.some(v=>v.node_id===step&&!!(line.candidates?.[v.id] as {job?:unknown}|undefined)?.job);
// What one request does, worked out on the line as it stands and returned for one save. The request is all or nothing: when any change in it cannot be
// made, nothing is changed and each change says why. The whole request is refused, and nothing is returned, when the switch is off, when it is not read
// as a request of this commercial, or when his words or their time do not pass.
// Refused whole, with a sentence for every change: while the full cut reads approved; when he saved the shot list himself after he said this (ownerPlanAt);
// when he undid a change on these same words, or undid one after he said them. His later word stands.
export function planChange(line:Line&{plan_changes?:PlanChange[]},available:Availability,ask:PlanAsk,now:string,allowed:boolean,ownerPlanAt:string|null):{change:PlanChange|null;outcomes:PlanOutcome[]}{
 if(!allowed)throw new RuleError(423,PLAN_OFF);
 if(typeof ask.request_id!=='string'||!UUID.test(ask.request_id))throw new RuleError(400,'Name the shot-list request by its own id');
 if(ask.project_id!==line.project_id||ask.event_id!==planEventId(line.project_id,ask.request_id))throw new RuleError(400,'Use the request ID issued for this shot-list request of this commercial.');
 const read=readPlanOps(ask.ops);if('problem' in read)throw new RuleError(read.problem.startsWith('One request')?422:400,read.problem+'. Nothing was changed.');
 const fault=wordsProblem(ask.his_words);if(fault)throw new RuleError(400,'his_words: '+fault);
 if(!isTime(ask.said_at)||!isTime(now))throw new RuleError(400,'said_at: use an ISO time with its zone');
 const ops=read.ops,said=Math.min(Date.parse(ask.said_at),Date.parse(now)),said_at=new Date(said).toISOString();
 const whole=(reason:string)=>({change:null,outcomes:ops.map(op=>({op:op.op,shot_id:op.shot_id,outcome:'refused' as const,reason}))});
 const cut=nodes(line).find(n=>n.role==='final');
 if(cut&&statusFor(line,cut.id,available).state==='approved')return whole('The full cut is approved and rests on the whole shot list. He changes it himself, in Settings');
 if(ownerPlanAt&&!(Date.parse(ownerPlanAt)<=said))return whole('He saved the shot list himself after he said this, so his own list stands. Ask him again');
 const undid=(line.plan_changes||[]).filter(c=>c.undone_at);
 if(undid.some(c=>!c.tapped&&c.his_words===ask.his_words))return whole('He undid a shot-list change on these words. Ask him again before it is made a second time');
 if(undid.some(c=>!(Date.parse(c.undone_at||'')<=said)))return whole('He undid a shot-list change after he said this, so his undo stands. Ask him again');
 const worked=planEffect(line,available,ops);if('outcomes' in worked)return worked;
 if(ask.confirm_reset!==undefined&&ask.confirm_reset!==true)throw new RuleError(400,'confirm_reset is true or left out');
 if(worked.waits_again.length&&ask.confirm_reset!==true)return whole(resetWords(worked.waits_again));
 const change:PlanChange={id:ask.event_id,request_id:ask.request_id,ops,his_words:ask.his_words,said_at,by:relayedBy(line.project_id),at:now,...worked};
 return {change,outcomes:ops.map(op=>({op:op.op,shot_id:op.shot_id,outcome:'done',reason:op.op==='add'?'Added':op.op==='insert'?(oneAnimatic(line)?'Inserted inside the cut. The animatic and its approval stand':'Inserted inside the cut. The scene, the animatic and their approvals stand'):op.op==='remove'?'Taken off the plan. Its files stay in history':'Renamed'}))};
}
// The steps of one shot: its 3D frame on a commercial moved to Frames, its still and its clip.
export const shotSteps=(line:Pick<Line,'frames'>,shotId:string)=>[...(framesOn(line)?[shotId+':frame']:[]),shotId+':reference',shotId+':clip'];
// What the changes do to the shot list as it stands, judged in order on the list as the changes before them left it. All or nothing: a change that cannot be
// made refuses the whole list, each change saying why.
function planEffect(line:Line&{plan_changes?:PlanChange[]},available:Availability,ops:PlanOp[]):Pick<PlanChange,'before'|'after'|'set_aside'|'waits_again'>|{change:null;outcomes:PlanOutcome[]}{
 const whole=(reason:string)=>({change:null,outcomes:ops.map(op=>({op:op.op,shot_id:op.shot_id,outcome:'refused' as const,reason}))});
 const before=shotsOf(line),working=before.map(s=>({...s})),refusals=new Map<number,string>(),setAside:SetAside[]=[];
 const used=new Set(line.versions.map(v=>v.node_id.split(':')[0])),fold=(id:string)=>id.toLowerCase();
 ops.forEach((op,i)=>{
  const at=working.findIndex(s=>s.id===op.shot_id);
  if(op.op==='add'||op.op==='insert'){
   if(at>=0)return void refusals.set(i,'A shot with this id is already on the list');
   const twin=working.find(s=>fold(s.id)===fold(op.shot_id));if(twin)return void refusals.set(i,'Shot '+twin.id+' differs from this id only by letter case. Give the new shot another id');
   if(used.has(op.shot_id))return void refusals.set(i,'This id was used before and its files are kept in history. Give the new shot a new id, or ask him to undo the change that removed it');
   if(working.length>=PLAN_LIMITS.shots)return void refusals.set(i,'The shot list holds at most '+PLAN_LIMITS.shots+' shots');
   const after=op.after===null?-1:working.findIndex(s=>s.id===op.after);
   if(op.after!==null&&after<0)return void refusals.set(i,'There is no shot '+op.after+' on the list to put it '+(op.op==='insert'?'inside':'after'));
   working.splice(after+1,0,{id:op.shot_id,title:op.title});return;
  }
  if(at<0)return void refusals.set(i,'There is no shot with this id on the list');
  if(op.op==='rename'){if(working[at].title===op.title)return void refusals.set(i,'The shot already has this name');working[at].title=op.title;return;}
  if(working.length<=1)return void refusals.set(i,'The last shot is never taken off the list');
  const gone=working.splice(at,1)[0];
  if(before.some(s=>s.id===gone.id))setAside.push({shot_id:gone.id,title:gone.title,steps:shotSteps(line,gone.id).map(step=>{
   const v=line.versions.find(x=>x.id===line.current[step]&&x.node_id===step);let state='empty';try{state=statusFor(line,step,available).state;}catch{/* A step that cannot be read is said as empty. */}
   return {step,state:v?state:'empty',version:v?.number??null,paid:paidAt(line,step)};})});
 });
 if(refusals.size)return {change:null,outcomes:ops.map((op,i)=>({op:op.op,shot_id:op.shot_id,outcome:'refused',reason:refusals.get(i)||'Not made, because another change in this request could not be made and the request is all or nothing'}))};
 if(JSON.stringify(working)===JSON.stringify(before))return whole('The shot list would read exactly as it does now');
 // What reads approved now and would wait again once the list changes: worked out on a copy, by the application's own rule.
 const next=keepsPlan(ops)?line.plan_version:nextPlanVersion(line),after:Line={...line,shots:working,plan_version:next},waits:string[]=[];
 for(const n of nodes(line)){
  if(!nodes(after).some(m=>m.id===n.id))continue;
  let was='',now_='';try{was=statusFor(line,n.id,available).state;now_=statusFor(after,n.id,available).state;}catch{continue;}
  // A step marked as not reviewed here waits on nobody, so going from approved to marked is not waiting again.
  if(was==='approved'&&now_!=='approved'&&now_!=='skipped')waits.push(n.title);
 }
 return {before:{shots:before,plan_version:line.plan_version},after:{shots:working,plan_version:next},set_aside:setAside,waits_again:waits};
}
// HIS OWN TAP on the Frames strip (pick 3A): a + between two rows adds a shot there under the name he types, and a row's menu takes one off. One change
// per tap, saved at once and undone with one tap. It is his own act on the shot list, like a save in Settings, so it is never shown as relayed and a session's
// relayed change made on words he said before it yields to it. The new shot's id is made from its name, with a short suffix no shot has used.
export const TAP_UNDO_MS=30000;
export function tapShotId(title:string,taken:ReadonlySet<string>,suffix:()=>string):string{
 const base=title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,40).replace(/-+$/,'')||'shot';
 for(let i=0;i<20;i++){const id=base+'-'+suffix();if(SHOT_ID.test(id)&&![...taken].some(t=>t.toLowerCase()===id.toLowerCase()))return id;}
 throw new RuleError(409,'A new id for this shot could not be made. Try again.');
}
export function tapPlanChange(line:Line&{plan_changes?:PlanChange[]},available:Availability,op:PlanOp,eventId:string,actor:string,now:string):PlanChange{
 if(op.op==='rename')throw new RuleError(400,'Rename a shot in Settings');
 const read=readPlanOps([op]);if('problem' in read)throw new RuleError(400,read.problem.replace(/^Change 1: /,'')+'. Nothing was changed.');
 const worked=planEffect(line,available,read.ops);
 if('outcomes' in worked)throw new RuleError(422,worked.outcomes[0].reason+'. Nothing was changed.');
 return {id:eventId,request_id:eventId,ops:read.ops,his_words:'',said_at:now,by:actor,at:now,...worked,tapped:true};
}
// Applies a change returned above to the line, in the same save.
export function applyPlanChange(line:Line&{plan_changes?:PlanChange[]},change:PlanChange):void{
 line.shots=change.after.shots.map(s=>({...s}));line.plan_version=change.after.plan_version;
 (line.plan_changes??=[]).push(change);if(line.plan_changes.length>PLAN_LIMITS.changes)line.plan_changes.splice(0,line.plan_changes.length-PLAN_LIMITS.changes);
}
// His one tap that undoes a relayed change. It is taken while nothing has changed the shot list since, and while no full cut has been placed since: the
// list and its plan number go back exactly, so every step reads as it did before the change.
export function undoPlanChange(line:Line&{plan_changes?:PlanChange[]},changeId:unknown,actor:string,now:string):PlanChange{
 const change=typeof changeId==='string'?(line.plan_changes||[]).find(c=>c.id===changeId):undefined;
 if(!change)throw new RuleError(404,'That shot-list change was not found in this commercial.');
 if(change.undone_at)throw new RuleError(409,'That was already undone, and the shot list reads as it did before.');
 const latest=(line.plan_changes||[]).filter(c=>!c.undone_at).at(-1);
 if(latest!==change||line.plan_version!==change.after.plan_version||JSON.stringify(shotsOf(line))!==JSON.stringify(change.after.shots))throw new RuleError(409,'The shot list has changed since, so this can no longer be undone here. Change it in Settings.');
 if(line.versions.some(v=>v.node_id==='final'&&Date.parse(v.created_at)>=Date.parse(change.at)))throw new RuleError(409,'A full cut was placed after this change, so it can no longer be undone here. Change the shot list in Settings.');
 line.shots=change.before.shots.map(s=>({...s}));line.plan_version=change.before.plan_version;change.undone_at=now;change.undone_by=actor;return change;
}
// The newest relayed change that still stands, for the page's card. Read field by field from whatever the snapshot holds.
export function standingPlanChange(line:unknown):PlanChange|null{
 const all=isObj(line)&&Array.isArray(line.plan_changes)?line.plan_changes:[];
 const last=all.filter(c=>isObj(c)&&!c.undone_at&&!c.tapped).at(-1);
 return isObj(last)&&typeof last.id==='string'&&Array.isArray(last.ops)?last as unknown as PlanChange:null;
}

// THE CARD'S WORDS, shared by the page and the tests.
// fresh: the change shows on every review page for two days, until he taps OK. In Settings it shows for as long as it stands.
export const PLAN_CARD_MS=2*24*3600000;
const said=(text:unknown,max=200)=>typeof text==='string'?plainText(text,max).trim():'';
export const shotWord=(n:number)=>n===1?'1 shot':n+' shots';
// One plain line for each kind of change: "Removed 6 shots: S1-close-wide, ...", "Added S5 after S4", "Renamed S2 to ...".
export function changeLines(change:Pick<PlanChange,'ops'|'before'>):string[]{
 const title=(id:string)=>said(change.before.shots.find(s=>s.id===id)?.title)||id,out:string[]=[];
 const removed=change.ops.filter(op=>op.op==='remove').map(op=>op.shot_id),added=change.ops.filter(op=>op.op==='add'),inserted=change.ops.filter(op=>op.op==='insert'),renamed=change.ops.filter(op=>op.op==='rename');
 if(removed.length)out.push('Removed '+shotWord(removed.length)+': '+removed.map(id=>title(id)+' ('+id+')').join(', ')+'.');
 for(const op of added)if(op.op==='add')out.push('Added '+said(op.title)+' ('+op.shot_id+')'+(op.after?' after '+title(op.after):' first')+'.');
 for(const op of inserted)if(op.op==='insert')out.push('Inserted '+said(op.title)+' ('+op.shot_id+') inside the cut after '+title(op.after)+'. The scene and the animatic stay approved.');
 for(const op of renamed)if(op.op==='rename')out.push('Renamed '+op.shot_id+' to '+said(op.title)+'.');
 return out;
}
// What a removal set aside, counted: approved stills and clips, those waiting on him, those sent back, and how many were paid for.
export function setAsideWords(change:Pick<PlanChange,'set_aside'>):string{
 const steps=(change.set_aside||[]).flatMap(s=>s.steps||[]).filter(st=>st.version!==null);if(!steps.length)return '';
 const count=(state:string)=>steps.filter(st=>st.state===state).length,paid=steps.filter(st=>st.paid).length;
 const parts=[count('approved')?count('approved')+' approved':'',count('review')?count('review')+' waiting':'',count('changes_requested')?count('changes_requested')+' sent back':''].filter(Boolean);
 return 'Set aside: '+(parts.join(', ')||steps.length+' files')+(paid?' ('+paid+' paid for)':'')+'. Files stay in history.';
}
export const undoPlanRequest=(changeId:string):Record<string,unknown>=>({action:'undo_plan',change_id:changeId});
export const PLAN_UNDONE='Undone. The shot list is back as it was.';
export const planTitle=(commercial:string)=>'Shot list changed on your word in chat · relayed by the '+(plainText(commercial,120).trim()||'commercial’s')+' session';
// What History calls it.
export const PLAN_KIND='Shot list changed · relayed from chat';
// The change that stands and still shows on review pages: made in the last two days and not dismissed on this device.
export function freshPlanChange(line:unknown,now:number,dismissed:readonly string[]):PlanChange|null{
 const change=standingPlanChange(line);if(!change)return null;const at=Date.parse(change.at);
 return Number.isFinite(at)&&now-at<PLAN_CARD_MS&&!dismissed.includes(change.id)?change:null;
}
