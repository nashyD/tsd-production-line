import {inputsHold,setAside,LINE_LIMITS,type Line,type Node} from './model';
import {unprintable as unprintableText,readCardEntry,cardState,CARD_ROWS,CARD_LIMITS,type CardStateName,type CardAmount} from './cards';
import {gateLessons,LESSON_LIMITS,LESSON_FAMILIES,type GateLesson,type LessonFamily} from './lessons';
import {gateAsks,ASK_LIMITS,type GateAsk} from './asks';
import {readRules,cardCovers,heldBackRounds,stillsAtOnce,RULE_LIMITS,NO_SHOT_CARD} from './rules';
import {unsafeText,STEP_ID_SHAPE} from './evidence';
import {spendFor,microOf,shownAmount,SPEND_UNIT,type Amount} from './spend';
// The gate is the one small view of a commercial that a producing session may read. The relay writes it into the
// session's tsdpl folder as GATE.json; a session never writes it and nothing in it is an approval. Every rule here
// refuses when it is unsure, and nothing in this file can record or change a decision.
export const GATE_FORMAT='tsdpl-gate.v1';
// A gate last checked longer ago than GATE_LIMIT_MS, or whose verified read is older than READ_LIMIT_MS, is treated as
// missing. The owner can take an approval back for TAKE_BACK_MS. A job of FRESH_FROM_CREDITS or more needs a newly
// verified read no older than FRESH_LIMIT_MS.
export const GATE_LIMIT_MS=180000,READ_LIMIT_MS=330000,TAKE_BACK_MS=30000,FRESH_FROM_CREDITS=12,FRESH_LIMIT_MS=60000;
export type Tier='draft'|'final'|null;
// relayed is present, and true, only on a request for changes that a session relayed from the owner's words in its own chat. The note is then his words as the
// session quoted them. One he undid is left out of the gate. A decision of his own tap carries no such key, so a gate with no relayed decision is the gate it always was.
export type GateDecision={decision:'approved'|'changes_requested'|'withdrawn';scopes:string[];note:string;at:string;relayed?:true};
// version is the number of the earlier version a note was left on. The gate lists every note on the current version and, beside them, every
// note on the step that is still unresolved, from any earlier version: those stand against the step, and the Site asks a still's self-check to answer them.
export type GateNote={id:string;text:string;blocking:boolean;start_ms:number|null;end_ms:number|null;x:number|null;y:number|null;resolved:boolean;version?:number};
// held is present, and true, only on a step an active hold names, and capped only on a step an active spending cap names. A step with neither carries neither key.
// card is on the reference step of a shot that has a shot card, card_required on the reference step of a shot the card rule covers, and held_back on a reference or a clip
// where the likeness gate held takes back since his last word there. Each is there only while its rule is on for the commercial.
export type GateCard={id:string;number:number;sha256:string;state:Exclude<CardStateName,'none'>;approved_at:string|null;stills:number;quote:CardAmount|null;lines:string[]};
// The standing rules that are on for this commercial, as a session needs them. since is when the rule began to bind.
export type GateRules={cards?:{since:string};lessons?:{since:string};likeness?:{min_hundredths:number;tries:number;since:string};stills?:{max:2|3};guard?:{since:string};draft_cut?:{since:string};upscale_finals?:{shots:string[];face_shots:string[];since:string}};
export type GateStep={id:string;title:string;role:string;shot_id:string|null;depends_on:string[];state:string;reasons:string[];tier:Tier;historic:boolean;withdrawn:boolean;awaiting_decision:boolean;current:{version_id:string;number:number;sha256:string;name:string}|null;approved_sha256:string|null;approved_at:string|null;approved_draft_sha256:string|null;decisions:GateDecision[];notes:GateNote[];held?:true;capped?:true;card?:GateCard;card_required?:true;held_back?:number};
// The owner's stop on what sessions may make or offer at the steps it names, in his words. It is never a decision and it never changes a step's state.
export type GateHold={id:string;steps:string[]|'all';reason:string;set_at:string};
// A spending cap in the owner's words over the steps it names, with what sessions have reported against it. It is a record: nothing is reserved and it opens no work.
export type GateAllocation={id:string;steps:string[]|'all';cap:Amount&{unit:typeof SPEND_UNIT};attempts:number|null;words:string;set_at:string;spent:Amount;remaining:Amount;attempts_used:number};
// holds and allocations are each present only while at least one is active, so a commercial with neither has the gate it always had.
// rules, lessons and asks are each present only while there is one to carry: a rule he turned on, a lesson in scope with his lessons sent to this session, an ask that is open or was just settled.
export type Gate={format:typeof GATE_FORMAT;project_id:string;stage:string;review_since:string|null;line_revision:number;plan_version:number;server_time:string;marks:{step:string;since:string}[];steps:GateStep[];holds?:GateHold[];allocations?:GateAllocation[];rules?:GateRules;lessons?:GateLesson[];asks?:GateAsk[]};
// GATE.json is a gate plus three things from the relay: when it last confirmed with the server that nothing had moved
// (checked_at), when it took the verified read the content came from (read_at), both on its own clock, and the ids of
// the fresh-gate requests that verified read was taken to answer (answers).
export type GateFile=Gate&{checked_at:string;read_at:string;answers:string[]};
export type GateCode='pass'|'locked'|'stale_gate'|'wrong_stage'|'held'|'over_cap'|'undecided_candidate'|'input_mismatch'|'settling'|'needs_fresh'|'pass_used'|'needs_card'|'likeness_stop';
export type Verdict={ok:boolean;code:GateCode;reason:string;verdict_line:string};
export type SentFile={step:string;sha256:string};
type Clock=number|string|Date|null|undefined;
// Every ask names its commercial and the caller's own clock. The two stamps are read from the gate file itself, never from the caller.
type Ask={now:Clock;project_id:string;tier?:Tier;send?:SentFile[]};
// unit: the credits the quote is in, HF unless said. committed: what the asking folder has already committed and the gate cannot count yet, one entry for each
// pass given for a job whose file is not offered and each file offered and not placed as of this gate's read. credits is null when the amount cannot be read.
// refused is true for a paid file that was refused and not offered again: the job was paid for and the gate will never show it, so it counts the same.
// stills: how many stills this one check is for, one unless said. The quote is for all of them together.
export type Committed={step:string;credits:number|null;refused?:boolean};export type ProduceAsk=Ask&{quote:number;fresh?:boolean;unit?:string;committed?:Committed[];stills?:number};
// An offer names the exact file by its SHA-256. Work made before the commercial entered review says so and gives the time its job was submitted.
export type OfferAsk=Ask&{sha256:string;historic?:boolean;submitted_at?:string|null};

type Obj=Record<string,unknown>;
export const STATES:readonly string[]=['locked','ready','upload_needed','review','blocked','changes_requested','approved','skipped'];
export const STEP_ID=STEP_ID_SHAPE;
// The four steps the owner may mark as not reviewed here. The full cut waits on each of them, approved here or marked.
export const EARLY_STEPS:readonly string[]=['script','scene','voice','animatic'];
const ROLES=['script','scene','voice','animatic','frame','reference','clip','music','endcard','draft_cut','final'],EARLY=EARLY_STEPS;
// The most files a draft cut names: every clip's approved draft with the voice, music and end card. Any other job names twelve at most.
export const DRAFT_CUT_INPUTS=64,JOB_INPUTS=12;
// The refusal of every 1080p final while his draft cut rule binds it and the draft cut is not approved, in the one sentence a session reads.
export const CUT_FIRST='Approve the 480p draft cut before 1080p finals.';
// A 1080p first take (2026-10-20) is made from the same inputs a draft is made from, and names no draft of its own.
export const FIRST_TAKE_OWN='A 1080p first take names no draft of its own: this clip has no approved 480p draft beneath it';
// NO 480P DRAFT STEP (2026-10-27, once the provider dropped its draft mode; since
// 2026-10-23: "Just do 1080p clips."). Every clip is a 1080p take: no check, offer or placement is taken as a 480p draft, and the draft cut rule can no
// longer be turned on (rules.ts). A draft, a draft cut and the draft route stay readable wherever a record holds them from before, so nothing already on
// the line changes. The one sentence a session reads wherever it asks for a draft:
export const NO_DRAFT='The 480p draft step left the line on 2026-10-27: every clip is a 1080p take, checked and offered with --tier final';
// The shot card step left the line on 2026-11-04 (rules.ts). Take 3s read no card rule on any commercial, so a gate carries no card, no card requirement and
// no cards rule, and the shot card checks below are reached only by a gate a Site from before then wrote. The tool answers tsdpl card with this sentence.
export {NO_SHOT_CARD};
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/,REQUEST_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Characters that draw nothing or change how the text around them is drawn: controls of both ranges, format and direction marks, line separators and half pairs.
const UNPRINTABLE_EACH=/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu;
export const unprintable=unprintableText;
// One line of text that is safe to print: each such character becomes a space.
export const plainText=(v:string,max:number)=>v.replace(UNPRINTABLE_EACH,' ').replace(/ {2,}/g,' ').slice(0,max);
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v);
const obj=(v:unknown):Obj=>isObj(v)?v:{};
const arr=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const has=(o:Obj,key:string)=>Object.prototype.hasOwnProperty.call(o,key);
const own=(o:unknown,key:unknown):unknown=>isObj(o)&&typeof key==='string'&&has(o,key)?o[key]:undefined;
const text=(v:unknown,max:number):string|null=>typeof v==='string'&&v.length<=max?v:null;
const whole=(v:unknown):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
const part=(v:unknown):number|null=>typeof v==='number'&&v>=0&&v<=1?v:null;
const isStamp=(v:unknown):v is string=>typeof v==='string'&&ISO.test(v)&&Number.isFinite(Date.parse(v));
const stamp=(v:unknown):string|null=>isStamp(v)?new Date(Date.parse(v)).toISOString():null;
const sha=(v:unknown):string|null=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)?v:null;
const isTexts=(v:unknown,max:number,count:number):v is string[]=>Array.isArray(v)&&v.length<=count&&v.every(x=>typeof x==='string'&&x.length<=max);
const texts=(v:unknown,max:number,count:number):string[]=>arr(v).filter((x):x is string=>typeof x==='string'&&x.length<=max).slice(0,count);
const tierOf=(v:unknown):Tier=>v==='draft'||v==='final'?v:null;
const exact=(o:Obj,keys:readonly string[],optional:readonly string[]=[])=>Object.keys(o).every(k=>keys.includes(k)||optional.includes(k))&&keys.every(k=>has(o,k));
const ms=(v:Clock)=>typeof v==='number'?v:v instanceof Date?v.getTime():isStamp(v)?Date.parse(v):NaN;
const listed=(items:string[])=>items.length>4?items.slice(0,4).join(', ')+' and '+(items.length-4)+' more':items.join(', ');
// Text the gate repeats from the line is held to the rule stored descriptions pass: no URL, local path or credential shape. The owner's own notes are his words and stay as written.
const screened=(v:string,max:number,instead:string)=>unsafeText(v,max)?instead:v;
// The bytes a value takes in the stored record. One that cannot be measured counts as too large.
const storedBytes=(v:unknown):number=>{try{return new TextEncoder().encode(JSON.stringify(v===undefined?{}:v)).byteLength;}catch{return Infinity;}};

// How one version stands with the owner. It reads decisions and never writes one. The same reading backs the gate
// projection and the candidate refusals, so the session tool and the server cannot disagree about it.
export type StepLike={id:string;role:string;depends_on:string[];scopes:string[]};
// tagged: the server holds a record beside this version saying how it arrived and at which tier. Without one the tier is unknown.
export type Standing={version_id:string;sha256:string;tagged:boolean;tier:Tier;historic:boolean;withdrawn:boolean;rejected:boolean;approved:boolean;approved_at:string|null;inputs_changed:boolean|null};
// beside: the record says this version was never made the current version of its step, as a take the likeness gate held back or an option that is not the lead.
type VersionLike={id:string;number:number;hash:string;name:string;inputs:Obj;beside:boolean};
type Ruling={decision:GateDecision['decision'];scopes:string[];note:string;at:string|null;relayed:boolean};
function versionsAt(line:Obj,stepId:string):VersionLike[]{
 return arr(line.versions).flatMap(raw=>{const v=obj(raw),id=text(v.id,120),hash=sha(v.hash),number=whole(v.number);const beside=id?obj(own(line.candidates,id)).beside:undefined;return id&&hash&&number!==null&&v.node_id===stepId?[{id,number,hash,name:text(v.name,240)||'',inputs:obj(v.input_versions),beside:beside==='held_back'||beside==='alternate'}]:[];}).sort((a,b)=>a.number-b.number);
}
// A relayed decision the owner undid is passed over here, and so is one that is anything other than a request for changes, so nothing that reads how a
// version stands ever meets either.
function rulings(line:Obj,v:VersionLike):Ruling[]{
 return arr(line.decisions).flatMap(raw=>{const d=obj(raw),decision=d.decision;return d.version_id===v.id&&d.hash===v.hash&&!setAside(raw)&&(decision==='approved'||decision==='changes_requested'||decision==='withdrawn')?[{decision,scopes:texts(d.scopes,60,40),note:text(d.note,4000)||'',at:stamp(d.created_at),relayed:!!d.relayed}]:[];});
}
// The record the server keeps beside a version. One that is missing, or whose tier or withdrawal cannot be read, is no record.
function recordOf(line:Obj,versionId:string):{tier:Tier;withdrawn:boolean;historic:boolean}|null{
 const stored=own(line.candidates,versionId);if(!isObj(stored)||!has(stored,'tier')||!(stored.tier===null||stored.tier==='draft'||stored.tier==='final'))return null;
 const gone=stored.withdrawn_at;if(!(gone===null||gone===undefined||(typeof gone==='string'&&gone.length>0)))return null;
 return {tier:stored.tier,withdrawn:typeof gone==='string',historic:obj(stored.job).historic===true};
}
function stand(line:Obj,step:StepLike,v:VersionLike):Standing{
 // The approval time is the newest approval still relied on: the last approval of each criterion, whatever else was said since.
 const latest=new Map<string,Ruling>(),agreed=new Map<string,string|null>();for(const d of rulings(line,v))for(const scope of d.scopes){latest.set(scope,d);if(d.decision==='approved')agreed.set(scope,d.at);}
 const stored=recordOf(line,v.id),approved=step.scopes.length>0&&step.scopes.every(s=>latest.get(s)?.decision==='approved');
 // Unknown is kept apart from "unchanged": each reader takes the answer that refuses.
 let inputs_changed:boolean|null=null;try{inputs_changed=!inputsHold(line as unknown as Line,v.inputs as Record<string,string|null>,step as unknown as Node);}catch{inputs_changed=null;}
 const times=(step.scopes.length&&step.scopes.every(s=>agreed.has(s))?step.scopes.map(s=>agreed.get(s)):[...agreed.values()]),approved_at=times.length&&times.every(t=>!!t)?(times as string[]).sort().at(-1)||null:null;
 return {version_id:v.id,sha256:v.hash,tagged:!!stored,tier:stored?stored.tier:null,historic:!!stored&&stored.historic,withdrawn:!!stored&&stored.withdrawn,rejected:step.scopes.some(s=>latest.get(s)?.decision==='changes_requested'),approved,approved_at,inputs_changed};
}
// A decision carries no id in the gate file, and the file keeps the shape it has. A session names a decision of the owner by what the gate does carry: the
// version it was made on, the moment it was saved and what it was. The Site reads that name back to the decision it stands for. Null when the moment cannot be read.
export const decisionRef=(versionId:string,decision:{decision:string;at:string}):string|null=>{
 const at=isStamp(decision.at)?Date.parse(decision.at):NaN,kind=decision.decision==='approved'?'a':decision.decision==='changes_requested'?'c':decision.decision==='withdrawn'?'w':'';
 return typeof versionId==='string'&&versionId.length>0&&versionId.length<=120&&Number.isSafeInteger(at)&&at>=0&&kind?versionId+'.'+at+'.'+kind:null;
};
export function standingOf(line:unknown,step:StepLike,versionId:unknown):Standing|null{const l=obj(line),v=versionsAt(l,step.id).find(x=>x.id===versionId);return v?stand(l,step,v):null;}
// One undecided version per step. A version waits on the owner while he could still approve it: it was not withdrawn,
// he has not sent it back or fully approved it, and it was made against the inputs that stand today.
export const awaitsDecision=(state:string,s:Standing|null)=>!!s&&!s.withdrawn&&(state==='review'||state==='upload_needed'||(state==='blocked'&&s.inputs_changed!==true&&!s.rejected&&!s.approved));
// The draft a 1080p final may be made from: the clip's current version when it is an approved draft, or the draft behind
// a final that has not been approved, as long as that draft is approved and was made against today's inputs. The draft
// behind a final is the newest draft beneath it, so once the owner takes that draft's approval back no older draft stands
// in for it. His approval of exact bytes stands whatever the session said of them before: a withdrawal matters only while a version is undecided.
// A version beside the step, held back under his likeness gate, was never at the step: it is passed over, so it never stands in for the draft he approved.
export function approvedDraftVersionOf(line:unknown,step:StepLike,state:string):{version_id:string;sha256:string}|null{
 if(step.role!=='clip')return null;const l=obj(line),all=versionsAt(l,step.id),current=all.find(v=>v.id===own(l.current,step.id));if(!current)return null;
 const now=stand(l,step,current);if(now.tier==='draft')return state==='approved'?{version_id:current.id,sha256:current.hash}:null;
 if(now.tier!=='final'||state==='approved')return null;
 const draft=all.filter(v=>v.number<current.number&&!v.beside).map(v=>stand(l,step,v)).filter(s=>s.tier==='draft').at(-1);
 return draft&&draft.approved&&draft.inputs_changed===false?{version_id:draft.version_id,sha256:draft.sha256}:null;
}
export function approvedDraftOf(line:unknown,step:StepLike,state:string):string|null{return approvedDraftVersionOf(line,step,state)?.sha256||null;}

// The owner's active holds, read from the line. A hold that has been lifted is not listed. One that cannot be read is kept as a hold on every step with no
// words and no id, which the strict reader refuses: a hold that cannot be read never opens work.
const UNREAD_HOLD:GateHold={id:'',steps:'all',reason:'',set_at:''};
function holdsOf(line:Obj):GateHold[]{
 if(line.holds===undefined)return [];if(!Array.isArray(line.holds))return [UNREAD_HOLD];
 return line.holds.flatMap((raw):GateHold[]=>{
  const h=obj(raw),lifted=h.lifted_at;if(isObj(raw)&&typeof lifted==='string'&&lifted.length>0)return [];
  const id=text(h.id,120),reason=text(h.reason,300),since=stamp(h.set_at),steps=h.steps==='all'?'all' as const:isTexts(h.steps,120,200)&&h.steps.length?[...new Set(h.steps)]:null;
  return lifted===null&&id&&reason&&since&&steps?[{id,steps,reason:screened(reason,300,'(reason withheld)'),set_at:since}]:[UNREAD_HOLD];
 });
}
const covers=(scope:{steps:string[]|'all'},stepId:string)=>scope.steps==='all'||scope.steps.includes(stepId);
// The owner's active spending caps, read from the line, each with what the spend rule counts against it. A cap that has ended is not listed. One that
// cannot be read comes out in a form the strict reader refuses, so a cap that cannot be read never opens work.
const NO_AMOUNT:Amount={amount_minor:-1,scale:0},UNREAD_CAP:GateAllocation={id:'',steps:'all',cap:{...NO_AMOUNT,unit:SPEND_UNIT},attempts:null,words:'',set_at:'',spent:NO_AMOUNT,remaining:NO_AMOUNT,attempts_used:0};
const capOf=(v:unknown):GateAllocation['cap']|null=>{const c=obj(v),amount_minor=whole(c.amount_minor),scale=whole(c.scale);return isObj(v)&&amount_minor!==null&&scale!==null&&scale<=6&&c.unit===SPEND_UNIT?{amount_minor,scale,unit:SPEND_UNIT}:null;};
function allocationsOf(snapshot:Obj,line:Obj):GateAllocation[]{
 if(line.allocations===undefined)return [];if(!Array.isArray(line.allocations))return [UNREAD_CAP];
 const counted=spendFor(snapshot).allocations;
 return line.allocations.flatMap((raw):GateAllocation[]=>{
  const a=obj(raw),ended=a.ended_at;if(isObj(raw)&&typeof ended==='string'&&ended.length>0)return [];
  const id=text(a.id,120),words=text(a.words,300),since=stamp(a.set_at),cap=capOf(a.cap),steps=a.steps==='all'?'all' as const:isTexts(a.steps,120,200)&&a.steps.length?[...new Set(a.steps)]:null;
  const attempts=a.attempts===null?null:whole(a.attempts),used=counted.find(x=>x.id===id);
  return ended===null&&id&&words&&since&&cap&&steps&&(a.attempts===null||(attempts!==null&&attempts>=1&&attempts<=99))&&used?[{id,steps,cap,attempts,words:screened(words,300,'(words withheld)'),set_at:since,spent:used.spent,remaining:used.remaining,attempts_used:used.attempts_used}]:[UNREAD_CAP];
 });
}
// The hold a step is under, if any, for the server's refusal when a session's file arrives there. It reads the line and decides nothing about the owner.
export const holdOn=(line:unknown,stepId:string):{id:string;reason:string}|null=>{const hold=holdsOf(obj(line)).find(h=>covers(h,stepId));return hold?{id:hold.id,reason:hold.reason||'the hold on record could not be read'}:null;};
export const HELD='This step is on hold: ';

// The projection the relay writes. Every field is read and rebuilt one by one, so a key this function does not name
// can never pass through: no audit, no source evidence, no reported claims, no provider observations, no account or
// viewer ids, and nothing about another commercial. A field it cannot read is never given a default that opens work:
// the step, or the whole gate, comes out in a form the strict reader refuses.
export function gateFor(snapshot:unknown,serverTime:string):Gate{
 const s=obj(snapshot),line=obj(s.line),rollout=obj(s.rollout),project_id=text(line.project_id,120)||'';
 // Only the real workspace of a commercial at review can open work. A validation workspace never reads as review.
 let stage=s.mode==='validation'?'validation':s.mode==='pilot'&&rollout.project_id===project_id&&typeof rollout.stage==='string'&&/^[a-z_]{1,20}$/.test(rollout.stage)?rollout.stage:'unknown';
 const review_since=stage==='review'?stamp(rollout.updated_at):null;
 // At review the application still takes no version until the owner and the shot list are saved. It takes none from a session once the line holds as
 // many versions as sessions may add, or while the record has less room left than one more file with the largest description could need.
 // Each of those reads as a stage of its own, which opens nothing, so no credit is spent on a file the application would refuse.
 if(stage==='review'){
  const owner=typeof line.owner==='string'?line.owner.trim():'',room=LINE_LIMITS.placement_bytes;
  if(!Array.isArray(line.versions)||!Array.isArray(line.shots))stage='unknown';else if(!line.shots.length||!owner||owner==='Owner assignment pending')stage='setup';
  else if(line.versions.length>=LINE_LIMITS.session_versions||storedBytes(line.candidates)>LINE_LIMITS.candidate_bytes-room||storedBytes(line)>LINE_LIMITS.line_bytes-room)stage='full';
 }
 const marks:Gate['marks']=[],steps:GateStep[]=[];
 for(const raw of arr(s.steps)){
  const st=obj(raw),id=text(st.id,120)||'',role=text(st.role,20)||'',needs=st.depends_on,criteria=st.scopes,why=st.reasons;
  // A list that is missing or malformed is never read as empty: an empty list of prerequisites would open the step.
  const lists=isTexts(needs,120,100)&&isTexts(criteria,60,40)&&isTexts(why,600,100),step:StepLike={id,role,depends_on:lists?[...needs]:[],scopes:lists?[...criteria]:[]};
  if(st.skip!==undefined)marks.push({step:id,since:stamp(obj(st.skip).created_at)||''});
  const v=versionsAt(line,id).find(x=>x.id===own(line.current,id)),now=v?stand(line,step,v):null;
  // The tier of a clip lives in the record beside its version. A clip version with no record reads as unknown, never as a finished clip.
  const state=lists&&typeof st.state==='string'&&/^[a-z_]{1,30}$/.test(st.state)&&!(role==='clip'&&now&&!now.tagged)?st.state:'unknown';
  const decisions=v?rulings(line,v).flatMap((d):GateDecision[]=>d.at?[{decision:d.decision,scopes:d.scopes.filter(scope=>step.scopes.includes(scope)),note:d.note,at:d.at,...(d.relayed?{relayed:true as const}:{})}]:[]).slice(-200):[];
  const notes=v?arr(line.notes).flatMap(n=>{const note=obj(n),nid=text(note.id,120),words=text(note.text,4000),resolved=typeof note.resolved_at==='string'&&note.resolved_at.length>0,here=note.version_id===v.id;
   if(!nid||words===null||note.node_id!==id||(!here&&resolved))return [];const earlier=here?null:versionsAt(line,id).find(x=>x.id===note.version_id);
   // A note that names no version of this step is no note of it.
   if(!here&&(!earlier||typeof earlier.number!=='number'))return [];
   return [{id:nid,text:words,blocking:note.blocking===true,start_ms:whole(note.start_ms),end_ms:whole(note.end_ms),x:part(note.x),y:part(note.y),resolved,...(here?{}:{version:earlier!.number as number})}];}).slice(-500):[];
  // A step also becomes approved again when the owner resolves a must-fix note on it, so the newest such resolve counts with the approvals.
  const resolved=arr(line.notes).flatMap(n=>{const note=obj(n);return note.node_id===id&&note.blocking===true&&note.resolved_at!==null&&note.resolved_at!==undefined?[stamp(note.resolved_at)]:[];});
  const approved_at=state==='approved'&&now&&now.approved_at&&resolved.every(at=>!!at)?[now.approved_at,...resolved as string[]].sort().at(-1)||null:null;
  steps.push({id,title:screened(text(st.title,400)||'',400,'(title withheld)'),role,shot_id:text(st.shot_id,100),depends_on:step.depends_on,state,reasons:lists?why.map(reason=>screened(reason,600,'(reason withheld)')):[],tier:now&&role==='clip'?now.tier:null,historic:!!now&&now.historic,withdrawn:!!now&&now.withdrawn&&state!=='approved',awaiting_decision:awaitsDecision(state,now),current:v?{version_id:v.id,number:v.number,sha256:v.hash,name:screened(v.name,240,'(file name withheld)')}:null,approved_sha256:state==='approved'&&v?v.hash:null,approved_at,approved_draft_sha256:approvedDraftOf(line,step,state),decisions,notes});
 }
 // A hold names steps of this commercial. A step that has left the plan is dropped from it, and a hold left naming nothing holds nothing.
 const ids=new Set(steps.map(step=>step.id)),holds=holdsOf(line).flatMap((hold):GateHold[]=>{if(hold.steps==='all')return [hold];const named=hold.steps.filter(id=>ids.has(id));return named.length?[{...hold,steps:named}]:[];});
 for(const step of steps)if(holds.some(hold=>covers(hold,step.id)))step.held=true;
 const allocations=allocationsOf(s,line).flatMap((cap):GateAllocation[]=>{if(cap.steps==='all')return [cap];const named=cap.steps.filter(id=>ids.has(id));return named.length?[{...cap,steps:named}]:[];});
 for(const step of steps)if(allocations.some(cap=>covers(cap,step.id)))step.capped=true;
 // The standing rules he turned on for this commercial. With none, and no ask, everything below adds nothing and the gate is the one it always was.
 // A rules key that cannot be read comes out in a form the strict reader refuses: a rule that cannot be read never opens work.
 const read=readRules(line),on=read.rules,since=(at:string)=>({since:stamp(at)||''});
 const rules:GateRules|null=read.unread?UNREAD_RULES:on?{...(on.cards?{cards:since(on.cards.set_at)}:{}),...(on.lessons?{lessons:since(on.lessons.set_at)}:{}),...(on.likeness?{likeness:{min_hundredths:on.likeness.min_hundredths,tries:on.likeness.tries,...since(on.likeness.set_at)}}:{}),...(on.stills?{stills:{max:on.stills.max}}:{}),...(on.guard?{guard:since(on.guard.set_at)}:{}),...(on.draft_cut?{draft_cut:since(on.draft_cut.set_at)}:{}),...(on.upscale_finals?{upscale_finals:{shots:[...on.upscale_finals.shots],face_shots:[...on.upscale_finals.face_shots],...since(on.upscale_finals.set_at)}}:{})}:null;
 // A shot's card stands on its reference step: which card is current, how it stands with him, how many stills it opens and at what quote, and his own lines when he sent it back.
 // The card's words are never here. A card that cannot be read comes out in a form the reader refuses.
 if(on?.cards)for(const step of steps){
  if(step.role!=='reference'||!step.shot_id)continue;
  const entry=line.cards===undefined?null:isObj(line.cards)?readCardEntry(own(line.cards,step.shot_id)):'unread',now=entry&&entry!=='unread'?cardState(entry):null;
  if(entry==='unread')step.card=UNREAD_CARD;
  else if(now?.current&&now.state!=='none')step.card={id:now.current.id,number:now.current.number,sha256:now.current.sha256,state:now.state,approved_at:now.approved_at?stamp(now.approved_at):null,stills:now.stills,quote:now.quote,lines:now.lines.map(said=>{const row=CARD_ROWS.find(r=>r.key===said.row);return (row?row.label+': ':'')+said.text;})};
  if(cardCovers(line,step.shot_id))step.card_required=true;
 }
 // The rounds his likeness gate held back at a still or a clip since his last word there.
 if(on?.likeness)for(const step of steps)if(step.role==='reference'||step.role==='clip'){const rounds=heldBackRounds(line,step.id);if(rounds>0)step.held_back=Math.min(rounds,99);}
 // His lessons, only while he sends them to this commercial's session and at least one is in scope. Nothing about a lesson opens or locks work.
 const lessons=on?.lessons?gateLessons(s.lessons,project_id):[];
 // The asks of this commercial's sessions that are open or were settled in the last day, each with his answer. An ask names a step of this commercial or none.
 const asks=gateAsks(s.asks,serverTime).map(ask=>ask.step!==null&&!ids.has(ask.step)?{...ask,step:null}:ask);
 return {format:GATE_FORMAT,project_id,stage,review_since,line_revision:whole(line.revision)??-1,plan_version:whole(line.plan_version)??-1,server_time:stamp(serverTime)||'',marks,steps,...(holds.length?{holds}:{}),...(allocations.length?{allocations}:{}),...(rules?{rules}:{}),...(lessons.length?{lessons}:{}),...(asks.length?{asks}:{})};
}
const UNREAD_RULES:GateRules={likeness:{min_hundredths:-1,tries:0,since:''}},UNREAD_CARD:GateCard={id:'',number:0,sha256:'',state:'waiting',approved_at:null,stills:0,quote:null,lines:[]};

// Strict reading. A reader that met a key or a state it does not know could miss a new rule, so anything unexpected
// makes the whole gate unreadable, and an unreadable gate is locked.
const GATE_KEYS=['format','project_id','stage','review_since','line_revision','plan_version','server_time','marks','steps'],STAMP_KEYS=['checked_at','read_at','answers'],USED_KEYS=['holds','allocations','rules','lessons','asks'];
const STEP_KEYS=['id','title','role','shot_id','depends_on','state','reasons','tier','historic','withdrawn','awaiting_decision','current','approved_sha256','approved_at','approved_draft_sha256','decisions','notes'];
function readList<T>(v:unknown,max:number,read:(item:unknown)=>T|null):T[]|null{if(!Array.isArray(v)||v.length>max)return null;const out:T[]=[];for(const item of v){const one=read(item);if(one===null)return null;out.push(one);}return out;}
const readMark=(raw:unknown)=>isObj(raw)&&exact(raw,['step','since'])&&typeof raw.step==='string'&&raw.step.length<=120&&isStamp(raw.since)?{step:raw.step,since:raw.since}:null;
function readHold(raw:unknown):GateHold|null{
 if(!isObj(raw)||!exact(raw,['id','steps','reason','set_at']))return null;const {id,steps,reason,set_at}=raw;
 if(typeof id!=='string'||!id||id.length>120||typeof reason!=='string'||!reason||reason.length>300||!isStamp(set_at))return null;
 if(steps==='all')return {id,steps,reason,set_at};
 return isTexts(steps,120,200)&&steps.length>0&&new Set(steps).size===steps.length&&steps.every(step=>STEP_ID.test(step))?{id,steps:[...steps],reason,set_at}:null;
}
const readAmount=(raw:unknown):Amount|null=>{if(!isObj(raw)||!exact(raw,['amount_minor','scale']))return null;const amount_minor=whole(raw.amount_minor),scale=whole(raw.scale);return amount_minor!==null&&scale!==null&&scale<=6?{amount_minor,scale}:null;};
function readAllocation(raw:unknown):GateAllocation|null{
 if(!isObj(raw)||!exact(raw,['id','steps','cap','attempts','words','set_at','spent','remaining','attempts_used']))return null;const {id,steps,attempts,words,set_at}=raw;
 const cap=isObj(raw.cap)&&exact(raw.cap,['amount_minor','scale','unit'])?capOf(raw.cap):null,spent=readAmount(raw.spent),remaining=readAmount(raw.remaining),attempts_used=whole(raw.attempts_used);
 if(typeof id!=='string'||!id||id.length>120||typeof words!=='string'||!words||words.length>300||!isStamp(set_at)||!cap||!spent||!remaining||attempts_used===null)return null;
 if(!(attempts===null||(typeof attempts==='number'&&Number.isInteger(attempts)&&attempts>=1&&attempts<=99)))return null;
 // What remains is the cap less what was spent, and never below nothing. A file whose three figures disagree was not written by the application.
 const limit=microOf(cap) as bigint,used=microOf(spent) as bigint;if(microOf(remaining)!==(limit>used?limit-used:BigInt(0)))return null;
 const scope=steps==='all'?'all' as const:isTexts(steps,120,200)&&steps.length>0&&new Set(steps).size===steps.length&&steps.every(step=>STEP_ID.test(step))?[...steps]:null;
 return scope?{id,steps:scope,cap,attempts:attempts as number|null,words,set_at,spent,remaining,attempts_used}:null;
}
// relayed is taken only as true, and only on a request for changes: a session can relay his wish for a change and nothing else.
function readDecision(raw:unknown):GateDecision|null{
 if(!isObj(raw)||!exact(raw,['decision','scopes','note','at'],['relayed'])||(has(raw,'relayed')&&(raw.relayed!==true||raw.decision!=='changes_requested')))return null;const {decision,scopes,note,at}=raw;
 return (decision==='approved'||decision==='changes_requested'||decision==='withdrawn')&&isTexts(scopes,60,40)&&typeof note==='string'&&note.length<=4000&&isStamp(at)?{decision,scopes,note,at,...(raw.relayed===true?{relayed:true as const}:{})}:null;
}
function readNote(raw:unknown):GateNote|null{
 if(!isObj(raw)||!exact(raw,['id','text','blocking','start_ms','end_ms','x','y','resolved'],['version']))return null;const {id,blocking,start_ms,end_ms,x,y,resolved}=raw,words=raw.text;
 const time=(v:unknown):v is number|null=>v===null||whole(v)!==null,place=(v:unknown):v is number|null=>v===null||part(v)!==null;
 // A note of an earlier version is listed only while it is unresolved, and says which version it was left on.
 if(has(raw,'version')&&(whole(raw.version)===null||resolved!==false))return null;
 return typeof id==='string'&&!!id&&id.length<=120&&typeof words==='string'&&words.length<=4000&&typeof blocking==='boolean'&&typeof resolved==='boolean'&&time(start_ms)&&time(end_ms)&&place(x)&&place(y)?{id,text:words,blocking,start_ms,end_ms,x,y,resolved,...(has(raw,'version')?{version:raw.version as number}:{})}:null;
}
// The standing rules, each in the one form the application writes. A rules key is there only while at least one rule is on.
function readGateRules(raw:unknown):GateRules|null{
 const names=['cards','lessons','likeness','stills','guard','draft_cut','upscale_finals'];if(!isObj(raw)||!Object.keys(raw).length||Object.keys(raw).some(key=>!names.includes(key)))return null;
 const out:GateRules={},since=(v:unknown)=>isObj(v)&&exact(v,['since'])&&isStamp(v.since)?{since:v.since}:null,limits=RULE_LIMITS;
 if(has(raw,'cards')){const cards=since(raw.cards);if(!cards)return null;out.cards=cards;}
 if(has(raw,'lessons')){const lessons=since(raw.lessons);if(!lessons)return null;out.lessons=lessons;}
 if(has(raw,'likeness')){const k=raw.likeness;if(!isObj(k)||!exact(k,['min_hundredths','tries','since'])||!isStamp(k.since)||typeof k.min_hundredths!=='number'||!Number.isInteger(k.min_hundredths)||k.min_hundredths<limits.min_hundredths.min||k.min_hundredths>limits.min_hundredths.max||typeof k.tries!=='number'||!Number.isInteger(k.tries)||k.tries<limits.tries.min||k.tries>limits.tries.max)return null;out.likeness={min_hundredths:k.min_hundredths,tries:k.tries,since:k.since};}
 if(has(raw,'stills')){const stills=raw.stills;if(!isObj(stills)||!exact(stills,['max'])||!(stills.max===2||stills.max===3))return null;out.stills={max:stills.max};}
 if(has(raw,'guard')){const guard=since(raw.guard);if(!guard)return null;out.guard=guard;}
 if(has(raw,'draft_cut')){const cut=since(raw.draft_cut);if(!cut)return null;out.draft_cut=cut;}
 if(has(raw,'upscale_finals')){const u=raw.upscale_finals,ids=(v:unknown)=>isTexts(v,100,40)&&new Set(v as string[]).size===(v as string[]).length;if(!isObj(u)||!exact(u,['shots','face_shots','since'])||!isStamp(u.since)||!ids(u.shots)||!ids(u.face_shots)||!(u.shots as string[]).length||(u.face_shots as string[]).some(id=>!(u.shots as string[]).includes(id)))return null;out.upscale_finals={shots:[...u.shots as string[]],face_shots:[...u.face_shots as string[]],since:u.since};}
 return out;
}
const readQuote=(raw:unknown):CardAmount|null=>{if(!isObj(raw)||!exact(raw,['amount_minor','scale','unit']))return null;const amount_minor=whole(raw.amount_minor),scale=whole(raw.scale);return amount_minor!==null&&scale!==null&&scale<=6&&typeof raw.unit==='string'&&/^[A-Z][A-Z0-9_]{1,19}$/.test(raw.unit)?{amount_minor,scale,unit:raw.unit}:null;};
// A card on a reference step. Only an approved card carries the time of its approval, and only one he sent back carries his lines.
function readCard(raw:unknown):GateCard|null{
 if(!isObj(raw)||!exact(raw,['id','number','sha256','state','approved_at','stills','quote','lines']))return null;const {id,number,sha256,state,approved_at,stills,quote,lines}=raw;
 if(typeof id!=='string'||!id||id.length>120||typeof number!=='number'||!Number.isInteger(number)||number<1||number>LINE_LIMITS.cards_per_shot||!sha(sha256)||!(state==='waiting'||state==='changes_requested'||state==='approved'))return null;
 if(typeof stills!=='number'||!Number.isInteger(stills)||stills<1||stills>CARD_LIMITS.stills||!(quote===null||readQuote(quote))||!isTexts(lines,CARD_LIMITS.line+12,CARD_LIMITS.lines))return null;
 if(state==='approved'?!isStamp(approved_at):approved_at!==null)return null;if(state!=='changes_requested'&&lines.length)return null;
 return {id,number,sha256:sha256 as string,state,approved_at:approved_at as string|null,stills,quote:quote===null?null:readQuote(quote),lines:[...lines]};
}
function readLesson(raw:unknown):GateLesson|null{
 if(!isObj(raw)||!exact(raw,['n','id','text','family','since']))return null;const {n,id,family,since}=raw,words=raw.text;
 return typeof n==='number'&&Number.isSafeInteger(n)&&n>=1&&typeof id==='string'&&!!id&&id.length<=120&&typeof words==='string'&&!!words&&words.length<=LESSON_LIMITS.words&&typeof family==='string'&&(LESSON_FAMILIES as readonly string[]).includes(family)&&isStamp(since)?{n,id,text:words,family:family as LessonFamily,since}:null;
}
function readAsk(raw:unknown):GateAsk|null{
 if(!isObj(raw)||!exact(raw,['ask_id','step','answer','dismissed']))return null;const {ask_id,step,answer,dismissed}=raw;
 if(typeof ask_id!=='string'||!REQUEST_ID.test(ask_id)||!(step===null||(typeof step==='string'&&STEP_ID.test(step)))||typeof dismissed!=='boolean')return null;
 if(answer===null)return {ask_id,step,answer:null,dismissed};
 if(dismissed||!isObj(answer)||!exact(answer,['key','label','at'])||!(answer.key==='a'||answer.key==='b'||answer.key==='c')||typeof answer.label!=='string'||!answer.label||answer.label.length>ASK_LIMITS.label||!isStamp(answer.at))return null;
 return {ask_id,step,answer:{key:answer.key,label:answer.label,at:answer.at},dismissed};
}
function readStep(raw:unknown):GateStep|null{
 if(!isObj(raw)||!exact(raw,STEP_KEYS,['held','capped','card','card_required','held_back'])||(has(raw,'held')&&raw.held!==true)||(has(raw,'capped')&&raw.capped!==true))return null;
 // A card stands on a reference step only, and held-back rounds are counted at a still or a clip only.
 const card=has(raw,'card')?readCard(raw.card):null,rounds=raw.held_back;
 if((has(raw,'card')&&(!card||raw.role!=='reference'))||(has(raw,'card_required')&&(raw.card_required!==true||raw.role!=='reference')))return null;
 if(has(raw,'held_back')&&!(typeof rounds==='number'&&Number.isInteger(rounds)&&rounds>=1&&rounds<=99&&(raw.role==='reference'||raw.role==='clip')))return null;
 const {id,title,role,shot_id,depends_on,state,reasons,tier,historic,withdrawn,awaiting_decision,current,approved_sha256,approved_at,approved_draft_sha256}=raw;
 if(typeof id!=='string'||!id||id.length>120||typeof title!=='string'||title.length>400||typeof role!=='string'||!ROLES.includes(role)||typeof state!=='string'||!STATES.includes(state))return null;
 if(!(shot_id===null||(typeof shot_id==='string'&&shot_id.length<=100))||!isTexts(depends_on,120,100)||!isTexts(reasons,600,100)||!(tier===null||tier==='draft'||tier==='final')||typeof historic!=='boolean'||typeof withdrawn!=='boolean'||typeof awaiting_decision!=='boolean')return null;
 if(!(approved_sha256===null||sha(approved_sha256))||!(approved_at===null||isStamp(approved_at))||!(approved_draft_sha256===null||sha(approved_draft_sha256)))return null;
 let version:GateStep['current']=null;
 if(current!==null){if(!isObj(current)||!exact(current,['version_id','number','sha256','name']))return null;const {version_id,number,sha256,name}=current;if(typeof version_id!=='string'||!version_id||version_id.length>120||whole(number)===null||!sha(sha256)||typeof name!=='string'||name.length>240)return null;version={version_id,number:number as number,sha256:sha256 as string,name};}
 const decisions=readList(raw.decisions,200,readDecision),notes=readList(raw.notes,500,readNote);if(!decisions||!notes)return null;
 // A step with a version is never ready or locked, and only an approved step names approved bytes.
 const holds=['upload_needed','review','blocked','changes_requested','approved'].includes(state),empty=state==='ready'||state==='locked';
 if((holds&&!version)||(empty&&version)||(!version&&(tier!==null||historic||withdrawn||awaiting_decision||decisions.length>0||notes.length>0||approved_draft_sha256!==null)))return null;
 if(state==='approved'?!version||approved_sha256!==version.sha256||!approved_at:approved_sha256!==null||approved_at!==null)return null;
 // Only a clip has a tier. An approved draft names itself as the draft a final is made from, and no other version names one unless it is a final still to be approved.
 if((awaiting_decision&&withdrawn)||(role!=='clip'&&(tier!==null||approved_draft_sha256!==null)))return null;
 if(state==='approved'&&tier==='draft'?approved_draft_sha256!==approved_sha256:approved_draft_sha256!==null&&(tier!=='final'||state==='approved'))return null;
 return {id,title,role,shot_id,depends_on,state,reasons,tier,historic,withdrawn,awaiting_decision,current:version,approved_sha256:approved_sha256 as string|null,approved_at:approved_at as string|null,approved_draft_sha256:approved_draft_sha256 as string|null,decisions,notes,...(raw.held===true?{held:true as const}:{}),...(raw.capped===true?{capped:true as const}:{}),...(card?{card}:{}),...(raw.card_required===true?{card_required:true as const}:{}),...(typeof rounds==='number'?{held_back:rounds}:{})};
}
// The steps must be the workflow itself: each id says its role and its shot, each step waits on exactly the steps the
// workflow gives it, only an early step carries a mark, and nothing is approved above a step that is neither approved nor marked.
function workflow(steps:GateStep[],marks:Gate['marks']):boolean{
 const by=new Map(steps.map(s=>[s.id,s])),voice=by.has('voice')?['voice']:[],clips=steps.filter(s=>s.role==='clip').map(s=>s.id),marked=new Set(marks.map(m=>m.step));
 const same=(a:string[],b:string[])=>a.length===b.length&&[...a].sort().join('\n')===[...b].sort().join('\n');
 if(by.size!==steps.length||marked.size!==marks.length||marks.some(m=>!by.has(m.step)||!EARLY.includes(m.step)))return false;
 // A commercial moved to Frames has no Animatic step, and one that has not moved always has it. With Frames each shot has its 3D frame, the still waits on
 // that frame without taking it as an input, and the Scene and the Animatic are gone from the plan.
 const framed=!by.has('animatic');
 // One Animatic has the Animatic and neither Scene nor Voice. Its Animatic stands on the script alone, and with speech each clip and
 // the draft cut stand on it where they stood on the Voice; whether it has speech is read off the clips and the draft cut, all alike.
 const one=!framed&&!by.has('scene'),spoken=one&&steps.some(s=>(s.role==='clip'||s.role==='draft_cut')&&s.depends_on.includes('animatic')),sound=one?(spoken?['animatic']:[]):voice;
 if(one&&by.has('voice'))return false;
 for(const s of steps){
  if(!STEP_ID.test(s.id))return false;
  const cut=s.id.indexOf(':'),shot=cut<0?null:s.id.slice(0,cut),role=cut<0?s.id:s.id.slice(cut+1);
  if(s.role!==role||s.shot_id!==shot)return false;
  if(framed?role==='scene':role==='frame')return false;
  if(framed&&role==='reference'&&!by.has(shot+':frame'))return false;
  const needs=role==='script'?[]:role==='animatic'?(one?['script']:['script','scene',...voice]):role==='reference'?(framed?[]:['animatic']):role==='clip'?[shot+':reference',...sound]:role==='draft_cut'?[...clips,...sound,'music','endcard']:role==='final'?[...(framed?[]:['animatic']),...clips,'music','endcard']:['script'];
  if(!same(s.depends_on,needs)||s.depends_on.some(d=>!by.has(d))||(s.state==='skipped'&&!marked.has(s.id)))return false;
  // An approved draft cut stands on each clip's approved 480p draft, whatever 1080p final waits above it.
  if(s.state==='approved'&&s.depends_on.some(d=>{const dep=by.get(d),state=dep?.state;return state!=='approved'&&state!=='skipped'&&!(s.role==='draft_cut'&&dep?.role==='clip'&&dep.approved_draft_sha256!==null);}))return false;
 }
 return true;
}
export function readGate(raw:unknown):Gate|null{
 if(!isObj(raw)||!exact(raw,GATE_KEYS,[...STAMP_KEYS,...USED_KEYS])||raw.format!==GATE_FORMAT)return null;
 const project_id=text(raw.project_id,120),stage=text(raw.stage,20),line_revision=whole(raw.line_revision),plan_version=whole(raw.plan_version),server_time=raw.server_time,review_since=raw.review_since;
 if(!project_id||!stage||line_revision===null||plan_version===null||!isStamp(server_time)||!(review_since===null||isStamp(review_since)))return null;
 const marks=readList(raw.marks,8,readMark),steps=readList(raw.steps,200,readStep);if(!marks||!steps||!steps.length||!workflow(steps,marks))return null;
 // Holds are listed only while one is active, each names steps of this commercial, and a step says it is held exactly when a hold names it.
 const holds=has(raw,'holds')?readList(raw.holds,100,readHold):[];
 if(!holds||(has(raw,'holds')&&!holds.length)||new Set(holds.map(hold=>hold.id)).size!==holds.length||holds.some(hold=>hold.steps!=='all'&&hold.steps.some(id=>!steps.some(step=>step.id===id))))return null;
 if(steps.some(step=>(step.held===true)!==holds.some(hold=>covers(hold,step.id))))return null;
 // Spending caps are listed only while one is active, each names steps of this commercial, and a step says it is capped exactly when a cap names it.
 const allocations=has(raw,'allocations')?readList(raw.allocations,100,readAllocation):[];
 if(!allocations||(has(raw,'allocations')&&!allocations.length)||new Set(allocations.map(cap=>cap.id)).size!==allocations.length||allocations.some(cap=>cap.steps!=='all'&&cap.steps.some(id=>!steps.some(step=>step.id===id))))return null;
 if(steps.some(step=>(step.capped===true)!==allocations.some(cap=>covers(cap,step.id))))return null;
 // Each key of the standing rules is taken only in a consistent form: a card or a required card only with the card rule on, held-back rounds only with the
 // likeness gate on, and lessons only while they are sent to this session and there is at least one, each number and id once.
 const rules=has(raw,'rules')?readGateRules(raw.rules):null;if(has(raw,'rules')&&!rules)return null;
 // While the draft cut rule is on the commercial has the draft cut step.
 if(rules?.draft_cut&&!steps.some(step=>step.role==='draft_cut'))return null;
 if(steps.some(step=>((step.card||step.card_required)&&!rules?.cards)||(step.held_back!==undefined&&!rules?.likeness)))return null;
 const lessons=has(raw,'lessons')?readList(raw.lessons,LESSON_LIMITS.sent,readLesson):[];
 if(!lessons||(has(raw,'lessons')&&(!lessons.length||!rules?.lessons))||new Set(lessons.map(lesson=>lesson.n)).size!==lessons.length||new Set(lessons.map(lesson=>lesson.id)).size!==lessons.length)return null;
 // Asks are listed only while there is one, each once, and each names a step of this commercial or none.
 const asks=has(raw,'asks')?readList(raw.asks,ASK_LIMITS.listed,readAsk):[];
 if(!asks||(has(raw,'asks')&&!asks.length)||new Set(asks.map(ask=>ask.ask_id)).size!==asks.length||asks.some(ask=>ask.step!==null&&!steps.some(step=>step.id===ask.step)))return null;
 return {format:GATE_FORMAT,project_id,stage,review_since,line_revision,plan_version,server_time,marks,steps,...(holds.length?{holds}:{}),...(allocations.length?{allocations}:{}),...(rules?{rules}:{}),...(lessons.length?{lessons}:{}),...(asks.length?{asks}:{})};
}
export function readGateFile(raw:unknown):GateFile|null{
 const gate=readGate(raw);if(!gate||!isObj(raw)||!isStamp(raw.checked_at)||!isStamp(raw.read_at)||Date.parse(raw.read_at)>Date.parse(raw.checked_at))return null;
 const answers=raw.answers;if(!isTexts(answers,36,8)||answers.some(id=>!REQUEST_ID.test(id))||new Set(answers).size!==answers.length)return null;
 return {...gate,checked_at:raw.checked_at,read_at:raw.read_at,answers:[...answers]};
}
// What the relay writes to disk: a gate that reads cleanly, its two stamps, and the fresh requests this verified read answers. Null when any part is not usable.
export const stampGate=(gate:unknown,checkedAt:string,readAt:string,answers:string[]=[]):GateFile|null=>{const read=readGate(gate);return read?readGateFile({...read,checked_at:checkedAt,read_at:readAt,answers}):null;};

// The one rule. `check` decides whether a session may spend on a step; `offer` decides whether the gate shows the
// step open for a finished file. Both refuse on anything missing, old, unknown or inconsistent.
// One plain line for the session's ledger: what was asked, the gate revision, when the relay last verified it, and the outcome.
export function verdict(kind:'check'|'offer',gate:Gate|null,stepId:string,checked:number,code:GateCode,reason:string):Verdict{
 return {ok:code==='pass',code,reason,verdict_line:[kind+' '+plainText(String(stepId),120),'gate revision '+(gate?gate.line_revision:'unknown'),'verified '+(Number.isFinite(checked)?new Date(checked).toISOString():'never'),code==='pass'?'pass':'refused ('+code+')',plainText(reason,600)].join(' · ')};
}
function judge(kind:'check'|'offer',raw:unknown,stepId:string,asked:unknown,voiceBatchOffer=false):Verdict{
 const ask=obj(asked),file=readGateFile(raw),gate=file||readGate(raw),now=ms(ask.now as Clock),checked=isObj(raw)&&isStamp(raw.checked_at)?Date.parse(raw.checked_at):NaN,read=isObj(raw)&&isStamp(raw.read_at)?Date.parse(raw.read_at):NaN;
 const out=(code:GateCode,reason:string)=>verdict(kind,gate,stepId,checked,code,reason);
 if(!gate)return out('stale_gate',raw===null||raw===undefined?'No gate file was found. Open the relay window for this commercial and wait for its first write.':'The gate file could not be read as a '+GATE_FORMAT+' file. Wait for the relay to write it again.');
 if(!file)return out('stale_gate',read>checked?'The two time stamps on the gate file are out of order. Wait for the relay to write it again.':'The gate file carries no usable record of its last check. Wait for the relay to write it again.');
 if(!Number.isFinite(now))return out('stale_gate','This check was given no usable current time.');
 if(checked>now)return out('stale_gate','The gate file is dated in the future. Check the clock on this Mac, then wait for the relay to write it again.');
 if(now-checked>GATE_LIMIT_MS)return out('stale_gate',`The gate file was last verified ${Math.round((now-checked)/1000)} seconds ago and the limit is ${GATE_LIMIT_MS/1000}. Check that the relay window is open and awake. It writes no gate while it uploads a large file, so a long upload can also cause this.`);
 if(now-read>READ_LIMIT_MS)return out('stale_gate',`The verified read behind this gate is ${Math.round((now-read)/1000)} seconds old and the limit is ${READ_LIMIT_MS/1000}. Wait for the relay to read it again.`);
 if(typeof ask.project_id!=='string'||!ask.project_id)return out('locked','Name the commercial this is for. A gate file is read for one named commercial only.');
 if(ask.project_id!==file.project_id)return out('locked','This gate file belongs to another commercial ('+plainText(file.project_id,120)+').');
 if(file.stage==='setup')return out('wrong_stage','The owner and the shot list of this commercial are not saved yet, and the application takes no file until they are.');
 if(file.stage==='full')return out('wrong_stage','This commercial holds as many versions, or as much attached to them, as the application takes from a session. The review history is archived with the producer before another file is offered.');
 if(file.stage!=='review')return out('wrong_stage','This commercial reads as '+plainText(file.stage,20)+' and work opens only at review. The owner moves it there.');
 const by=new Map(file.steps.map(s=>[s.id,s])),step=by.get(stepId);if(!step)return out('locked','This commercial has no step with that id.');
 // The owner's hold comes before every other rule: nothing is made or offered at a held step until he lifts it.
 if(step.held)return out('held',HELD+plainText(file.holds?.find(hold=>covers(hold,stepId))?.reason||'no reason is on record',300));
 if(!(ask.tier===undefined||ask.tier===null||ask.tier==='draft'||ask.tier==='final'))return out('locked','A tier is either draft or final.');
 // No 480p draft is checked or offered any more (2026-10-27). The tool says final for a clip by itself; this is for a tool or a hand-written ask that still says draft.
 if(ask.tier==='draft')return out('locked',NO_DRAFT+'.');
 const tier=tierOf(ask.tier),files=ask.send===undefined?[]:ask.send,send:SentFile[]=[];
 const inputLimit=step.role==='draft_cut'?DRAFT_CUT_INPUTS:JOB_INPUTS;
 if(!Array.isArray(files)||files.length>inputLimit)return out('input_mismatch','A job names at most '+inputLimit+' input files.');
 for(const f of files){const sent=obj(f),hash=sha(sent.sha256);if(typeof sent.step!=='string'||!hash)return out('input_mismatch','Each input needs its step and the SHA-256 of the exact file.');send.push({step:sent.step,sha256:hash});}
 const quote=ask.quote,offered=sha(ask.sha256);
 if(kind==='check'&&!(typeof quote==='number'&&Number.isFinite(quote)&&quote>=0))return out('locked','Give the quote as a number of credits, zero or more.');
 if(kind==='offer'&&!offered)return out('input_mismatch','An offer names the SHA-256 of the exact file offered.');
 if(tier!==null&&step.role!=='clip')return out('locked','Only a clip is made as a draft and then a final.');
 if(tier===null&&step.role==='clip'&&!(kind==='offer'&&ask.historic===true))return out('locked','A clip is checked and offered as its 1080p final: say --tier final.');
 // Work is "made before the loop" only when its job was submitted before this commercial entered review, by the server's own record of that time.
 if(kind==='offer'&&ask.historic===true&&!(isStamp(ask.submitted_at)&&file.review_since!==null&&Date.parse(ask.submitted_at)<=Date.parse(file.review_since)))return out('locked','Only a job submitted before this commercial entered review is offered as made before the loop.'+(step.role==='clip'&&tier===null?' Say --tier final for this clip.':''));
 // At the draft cut a clip is ready once its 480p draft is approved, whatever 1080p final waits above it; everywhere else a prerequisite is approved or marked.
 const cut=step.role==='draft_cut',deps=step.depends_on.map(id=>by.get(id) as GateStep),settled=(d:GateStep)=>d.state==='approved'||d.state==='skipped',ready=(d:GateStep)=>settled(d)||(cut&&d.role==='clip'&&d.approved_draft_sha256!==null),waiting=deps.filter(d=>!ready(d));
 if(waiting.length)return out('locked','Locked. The owner has to approve '+listed(waiting.map(d=>(cut&&d.role==='clip'?'the 480p draft of ':'')+(d.title||d.id)))+' first.');
 // With Frames a still waits on its own shot's 3D frame: nothing is bought or offered there until he approves it. A still already at the step keeps its state.
 const frame=step.role==='reference'&&step.shot_id!==null?by.get(step.shot_id+':frame'):undefined;
 if(frame&&!settled(frame))return out('locked','Locked. The owner has to approve '+(frame.title||frame.id)+' first.');
 const drafts=cut?[]:deps.filter(d=>d.role==='clip'&&d.state==='approved'&&d.tier==='draft');
 if(drafts.length)return out('locked','Locked. '+listed(drafts.map(d=>d.title||d.id))+(drafts.length===1?' is':' are')+' approved as a 480p draft only, and the 1080p final has to be approved first.');
 // The full cut also waits on every early step, each approved here or marked by the owner, whether or not it is a direct prerequisite.
 const early=step.role==='final'?file.steps.filter(s=>EARLY.includes(s.id)&&!settled(s)):[];
 if(early.length)return out('locked','Locked. The owner has to approve '+listed(early.map(d=>d.title||d.id))+' here, or mark it as not reviewed here, first.');
 // The application's own reading of the step is never overruled: a step it reads as locked is locked, whatever its prerequisites show.
 if(step.state==='locked')return out('locked','Locked. '+(step.reasons.length?'The application says: '+listed(step.reasons.map(reason=>plainText(reason,200)))+'.':'The application reads this step as locked.'));
 // A marked step opens no work whatever its state reads. One he sent back reads changes requested and is still marked: he withdraws the mark first.
 if(step.state==='skipped'||file.marks.some(m=>m.step===step.id))return out('locked','The owner marked this step as not reviewed here, so the gate opens no work on it.');
 if(!voiceBatchOffer&&(step.awaiting_decision||(!step.withdrawn&&(step.state==='review'||step.state==='upload_needed'))))return out('undecided_candidate','A version at this step is still waiting for the owner\'s decision. Wait for it, or withdraw it before making another.');
 const finalize=tier==='final';
 if(finalize){
  if(step.state==='approved'&&step.tier!=='draft')return out('locked','This clip is already approved. A new version would replace an approved one.');
  // 1080P FIRST (2026-10-20: 1080p takes first, 480p skipped; the video model's draft mode is not offered to US accounts). A clip with no
  // 480p draft on record may take a native 1080p final as its first version, with the same inputs a draft names and no draft of its own. A clip that
  // went the draft route stays on it: its final is made from the draft he approved.
  const drafted=step.tier==='draft'||!!step.approved_draft_sha256;
  if(drafted&&(!step.approved_draft_sha256||(step.state!=='approved'&&step.tier!=='final')))return out('locked','A 1080p final needs the 480p draft of this clip approved first.');
  // His draft cut rule: no 1080p final is bought before he approves the whole commercial in 480p. A final whose job was submitted before he turned the rule
  // on, or made before the loop, is placed as it always was, so nothing already bought is stranded.
  const rule=file.rules?.draft_cut,bound=!!rule&&(kind==='check'||(ask.historic!==true&&!(isStamp(ask.submitted_at)&&Date.parse(ask.submitted_at)<=Date.parse(rule.since))));
  if(drafted&&bound&&by.get('draft_cut')?.state!=='approved')return out('locked',CUT_FIRST);
 }else if(step.state==='approved'&&!voiceBatchOffer)return out('locked',step.tier==='draft'?'The 480p draft of this clip is approved. The next job at this step is the 1080p final.':'This step is already approved. A new version would replace an approved one.');
 // THE STANDING RULES he turned on for this commercial come after every lock above and before the inputs are looked at.
 // The shot card: a still at a shot the card rule covers is not bought before he has approved its card, whatever the quote. While the current card of any shot
 // waits on him or was sent back, nothing is paid for at its still or its clip. A finished file is held here only where no card was ever sent and the rule binds
 // its job: the Site knows whether a card stood approved when a job was submitted, and the gate does not.
 const shotStill=step.role==='reference'?step:step.role==='clip'?by.get(step.shot_id+':reference'):undefined,card=shotStill?.card,cardWords=card?'shot card v'+card.number:'shot card';
 const many=kind==='check'?ask.stills:undefined,stills=many===undefined?1:many;
 if(!(typeof stills==='number'&&Number.isInteger(stills)&&stills>=1&&stills<=CARD_LIMITS.stills))return out('locked','Say how many stills this check is for: one, two or three.');
 if(stills>1&&step.role!=='reference')return out('locked','Only stills are made two or three at once.');
 if(kind==='check'){
  const paid=typeof quote==='number'&&quote>0,sentBack=card?.state==='changes_requested'?`The owner sent the ${cardWords} back${card.lines.length?': '+card.lines.map(line=>plainText(line,CARD_LIMITS.line+12)).join(' · '):''}. Send a revised card and wait for his approval.`:'';
  if(step.role==='reference'&&step.card_required&&card?.state!=='approved')return out('needs_card',!card?'This shot needs a shot card the owner has approved before a still is made. Send the card and wait for his approval.':sentBack||`The ${cardWords} is waiting for the owner's decision. No still is made before he approves it.`);
  if(card&&card.state!=='approved'&&paid)return out('needs_card',sentBack||`The ${cardWords} is waiting for the owner's decision. Nothing is paid for at this shot before he decides.`);
  if(step.role==='reference'){
   // How many stills is his number: the stills on the card he approved, within what he allows at once, or what he allows where the shot has no approved card.
   const most=stillsAtOnce(file.rules),opened=card?.state==='approved'?Math.min(card.stills,most):most;
   if(stills>opened)return card?.state==='approved'&&stills>card.stills?out('needs_card',`This check asks for ${stills} stills and the ${cardWords} the owner approved opens ${card.stills}. Ask for ${card.stills===1?'one':card.stills+' or fewer'}, or send a revised card.`):out('locked',file.rules?.stills?`This check asks for ${stills} stills and the owner allows ${most} at once for this commercial.`:`This check asks for ${stills} stills and this commercial takes one still at a time. The owner turns on stills at once in Standing rules.`);
   // The quote on the card he approved is the most this check may be for, in the card's own unit.
   const asked=typeof ask.unit==='string'&&/^[A-Z][A-Z0-9_]{1,19}$/.test(ask.unit)?ask.unit:SPEND_UNIT,limit=card?.state==='approved'&&card.quote?microOf(card.quote):null;
   if(card?.quote&&limit!==null&&paid){
    const figure=shownAmount(card.quote)+' '+card.quote.unit+' for '+(card.stills===1?'its one still':'its '+card.stills+' stills');
    if(asked!==card.quote.unit)return out('needs_card',`This check is quoted at ${quote} in ${asked} and the ${cardWords} the owner approved gives ${figure}. Send a revised card with the quote in the unit of the job.`);
    if((quote as number)*1e6>Number.MAX_SAFE_INTEGER||BigInt(Math.round((quote as number)*1e6))>limit)return out('needs_card',`This check is quoted at ${quote} ${asked} and the ${cardWords} the owner approved gives ${figure}. Send a revised card with the new quote and wait for his approval.`);
   }
  }
  // His likeness gate: once it has held back as many rounds here as he set, since his last word at this shot, nothing more is paid for until he says so.
  const stop=file.rules?.likeness,rounds=step.held_back||0;
  if(stop&&paid&&rounds>=stop.tries)return out('likeness_stop',`The owner's likeness gate has held back ${rounds} round${rounds===1?'':'s'} at this step since he last spoke here, and he set the stop at ${stop.tries}. Stop and ask him before another is made. The count starts again when he decides on a take at this step, decides on the card of this shot, or changes his likeness rule.`);
 }else if(step.role==='reference'&&step.card_required&&!card&&ask.historic!==true&&file.rules?.cards&&!(isStamp(ask.submitted_at)&&Date.parse(ask.submitted_at)<=Date.parse(file.rules.cards.since)))return out('needs_card','This shot needs a shot card the owner has approved, and none was sent. The application takes no still here that was bought after he turned shot cards on.');
 for(const sent of send){
  if(sent.step===step.id){
   if(!finalize)return out('input_mismatch','A step is named as its own input only when a final names its approved draft.');
   if(!step.approved_draft_sha256)return out('input_mismatch',FIRST_TAKE_OWN+'.');
   if(sent.sha256!==step.approved_draft_sha256)return out('input_mismatch','The draft you named differs from the draft the owner approved. Use the approved file.');
   continue;
  }
  const dep=by.get(sent.step);if(!dep||!step.depends_on.includes(sent.step))return out('input_mismatch',plainText(sent.step,120)+' is not a prerequisite of this step, so its file cannot be named as an input.');
  if(dep.state==='skipped')return out('input_mismatch',(dep.title||dep.id)+' is marked as not reviewed here, so no file from it can be named as an input.');
  // A clip in the draft cut is named by the 480p draft he approved. Where its 1080p final is approved since, the gate no longer carries that draft's hash, and
  // the Site checks it against the record when the file is placed.
  if(cut&&dep.role==='clip'){const want=dep.approved_draft_sha256??(dep.state==='approved'&&dep.tier!=='final'?dep.approved_sha256:null);if(want&&sent.sha256!==want)return out('input_mismatch','The draft named for '+(dep.title||dep.id)+' differs from the 480p draft the owner approved. Use that file.');continue;}
  if(dep.approved_sha256!==sent.sha256)return out('input_mismatch','The file for '+(dep.title||dep.id)+' differs from the version the owner approved. Use the approved file.');
 }
 // A final over an approved draft names that draft; a 1080p first take, with none beneath it, names none.
 if(finalize&&step.approved_draft_sha256&&!send.some(f=>f.step===step.id))return out('input_mismatch','Name the approved draft this final is made from.');
 // The draft cut names every file it is made from: each clip's approved draft, and the voice, music and end card. That list is its edit list.
 const unnamed=cut&&kind==='offer'?deps.filter(d=>d.state!=='skipped'&&!send.some(f=>f.step===d.id)):[];
 if(unnamed.length)return out('input_mismatch','Name every file the draft cut is made from. Missing: '+listed(unnamed.map(d=>d.title||d.id))+'.');
 const reference=step.role==='clip'?deps.find(d=>d.role==='reference'):undefined;
 if(reference&&!send.some(f=>f.step===reference.id))return out('input_mismatch','Name the approved reference this clip starts from.');
 if(kind==='offer'){
  // A draft and a final are different files, and no input is its own output: the bytes offered are never the bytes it was made from.
  if(send.some(f=>f.sha256===offered)||offered===step.approved_draft_sha256)return out('input_mismatch','The file offered is the same file as one of its inputs. Offer the new file this job made.');
  return out('pass','Open for this candidate.');
 }
 // The owner's spending caps over this step: the quote has to fit in what remains of each, and a paid job needs an attempt left under each.
 // A cap is a record of what sessions reported, and nothing is reserved on the Site. What remains moves only when a file is placed, so the quote is counted
 // together with what the asking folder has already committed at every step the cap covers: a wave of checks is never each measured against the same remainder.
 // A job that costs nothing is never stopped by a cap, and a cap is counted in HF, so a quote in another provider's credits is never measured against one.
 const credits=quote as number,most=BigInt(Number.MAX_SAFE_INTEGER),micro=(n:number)=>n*1e6<=Number.MAX_SAFE_INTEGER?BigInt(Math.round(n*1e6)):most,wanted=micro(credits),unit=ask.unit===undefined?SPEND_UNIT:ask.unit,owed=ask.committed===undefined?[]:ask.committed;
 if(typeof unit!=='string'||!/^[A-Z][A-Z0-9_]{1,19}$/.test(unit))return out('locked','Name the unit of the quote in capitals, such as HF or ELEVENLABS.');
 if(!Array.isArray(owed)||owed.length>4000||owed.some(item=>!isObj(item)||typeof item.step!=='string'))return out('locked','What this folder has already committed could not be read as a list of steps and credits.');
 if(unit===SPEND_UNIT&&wanted>BigInt(0))for(const cap of file.allocations||[]){
  if(!covers(cap,stepId))continue;const left=microOf(cap.remaining) as bigint,named='"'+plainText(cap.words,300)+'"';let ahead=BigInt(0),back=BigInt(0),tries=0,lost=0;
  for(const item of owed as Obj[]){
   const at=item.step as string,amount=item.credits;if(!covers(cap,at))continue;
   if(!(typeof amount==='number'&&Number.isFinite(amount)&&amount>=0))return out('pass_used',`What this folder already has a pass for or has on its way at ${plainText(at,120)} could not be read. Offer the file the last job there made, which clears the record. With nothing to offer, stop and tell the owner. Until then nothing can be counted under the cap he set for ${named}.`);
   // A paid file that was refused and not offered again is counted apart, so the sentence can say what it is: the session offers it again, or releases it once its step can take no file.
   if(item.refused===true){back+=micro(amount);if(amount>0)lost++;}else{ahead+=micro(amount);if(amount>0)tries++;}
  }
  const shown=(n:bigint)=>shownAmount({amount_minor:Number(n>most?most:n),scale:6}),aheadWords=ahead>BigInt(0)?`${shown(ahead)} HF already has a pass or is on its way to the owner under this cap`:'',backWords=back>BigInt(0)?`${aheadWords?'':'under this cap '}${shown(back)} HF was paid for a file that was refused`:'';
  if(wanted+ahead+back>left)return out('over_cap',aheadWords||backWords?`This job is quoted at ${credits} credit${credits===1?'':'s'}, and ${[aheadWords,backWords].filter(Boolean).join(', and ')}. Together that is more than the ${shownAmount(cap.remaining)} HF that remain of the ${shownAmount(cap.cap)} HF the owner allowed for ${named}. Ask him before spending more.`:`This job is quoted at ${credits} credit${credits===1?'':'s'} and ${shownAmount(cap.remaining)} HF remain of the ${shownAmount(cap.cap)} HF the owner allowed for ${named}. Ask him before spending more.`);
  const taken=[tries?`${tries} with a pass or on ${tries===1?'its':'their'} way to him`:'',lost?`${lost} paid for ${lost===1?'a file that was':'files that were'} refused`:''].filter(Boolean);
  if(cap.attempts!==null&&cap.attempts_used+tries+lost>=cap.attempts)return out('over_cap',`${cap.attempts===1?'The one attempt':'All '+cap.attempts+' attempts'} the owner allowed for ${named} ${cap.attempts===1?'is':'are'} ${taken.length?`taken: ${cap.attempts_used} reported${taken.length>1?', ':' and '}${taken.join(' and ')}`:'used'}. Ask him before making another.`);
 }
 // The take-back window covers every approval and mark this step rests on, all the way up, since taking any of them back
 // would lock this step again. It is measured on the server's clock, up to the relay's last confirmation that nothing had
 // moved: an approval the owner took back inside the window had already moved the line by then, so it can never be outrun.
 const above=new Map<string,GateStep>(),climb=(ids:string[])=>{for(const id of ids){const d=by.get(id);if(d&&!above.has(id)){above.set(id,d);climb(d.depends_on);}}};climb(step.depends_on);
 const asOf=Date.parse(file.server_time)+(checked-read),relied=[...above.values()].filter(settled).map(d=>d.state==='approved'?{title:d.title||d.id,at:Date.parse(d.approved_at||''),what:'became approved'}:{title:d.title||d.id,at:Date.parse(file.marks.find(m=>m.step===d.id)?.since||''),what:'was marked as not reviewed here'});
 if(finalize&&step.state==='approved')relied.push({title:step.title||step.id,at:Date.parse(step.approved_at||''),what:'became approved'});
 // His approval of the shot's card can be taken back like any other, so it settles with the rest.
 if(card?.state==='approved')relied.push({title:'The '+cardWords,at:Date.parse(card.approved_at||''),what:'was approved'});
 const newest=relied.find(r=>!Number.isFinite(r.at))||[...relied].sort((a,b)=>b.at-a.at)[0];
 if(newest&&!(asOf-newest.at>=TAKE_BACK_MS))return out('settling',`${newest.title} ${newest.what} less than ${TAKE_BACK_MS/1000} seconds before the gate was last checked, so the owner's take-back window is still open. Try again after the next relay check.`);
 if(credits>=FRESH_FROM_CREDITS&&ask.fresh!==true)return out('needs_fresh',`A job of ${FRESH_FROM_CREDITS} credits or more needs a newly verified gate. Run the check again with --fresh.`);
 if(credits>=FRESH_FROM_CREDITS&&now-read>FRESH_LIMIT_MS)return out('needs_fresh',`The verified read behind this gate is older than ${FRESH_LIMIT_MS/1000} seconds. Run the check again with --fresh and submit within a minute of the pass.`);
 return out('pass',`Open for one job of ${credits} credit${credits===1?'':'s'}${tier?' ('+tier+')':''}${stills>1?' for '+stills+' stills':''}.`);
}
// Both take the parsed GATE.json itself, stamps included. A gate object without its stamps is refused as stale.
export const mayProduce=(gateFile:unknown,stepId:string,ask:ProduceAsk):Verdict=>judge('check',gateFile,stepId,ask);
// This only queues a batch offer. The server independently checks its complete authorized ledger and exact combined hash.
export const mayOfferVoiceBatch=(gateFile:unknown,ask:OfferAsk):Verdict=>judge('offer',gateFile,'voice',ask,true);
export const mayOffer=(gateFile:unknown,stepId:string,ask:OfferAsk):Verdict=>judge('offer',gateFile,stepId,ask);

// The progress bar: one cell per step. Script, scene, voice and animatic lead; each shot is one column holding its
// reference and its clip; music, end card and final close. It takes the steps of a gate, which carry each version's tier
// and whether it still waits on the owner; the steps of a snapshot do not, and are refused by their type.
export type RailLook='locked'|'with_producer'|'waiting_on_you'|'changes_requested'|'draft_approved'|'approved'|'not_reviewed_here'|'blocked';
// held is present, and true, only on a step under a hold. A held step that would be the producer's move is nobody's until the owner lifts the hold; what waits on the owner still does.
// The same holds for a step he marked as not reviewed here, when the gate's marks are handed in.
// card is there only on the reference cell of a shot whose card is in play: waiting on him, sent back to the session, or still to come from it.
export type RailCell={id:string;title:string;role:string;shot_id:string|null;state:string;tier:Tier;historic:boolean;look:RailLook;whose_move:'owner'|'producer'|'nobody';held?:true;card?:'waiting'|'sent_back'|'to_come'};
// decisions are the owner's words on the current version, as the gate carries them. They are read for one thing: whether he sent that version back.
export type RailStep=Pick<GateStep,'id'|'title'|'role'|'shot_id'|'state'|'depends_on'|'tier'|'historic'|'withdrawn'|'awaiting_decision'|'held'|'card'|'card_required'|'approved_draft_sha256'>&{decisions?:GateDecision[]};
// other: steps that fit no place in the bar, kept so that nothing waiting on the owner is ever left out of the counts.
// frame is there only on a commercial moved to Frames: the shot's 3D frame, ahead of its still.
export type Rail={lead:RailCell[];shots:{id:string;title:string;frame?:RailCell|null;reference:RailCell|null;clip:RailCell|null}[];tail:RailCell[];other:RailCell[];cells:RailCell[];counts:{approved:number;not_reviewed_here:number;waiting_on_you:number;total:number}};
// marks: the gate's own list of the steps he marked as not reviewed here. A session's file is refused at a marked step whatever its state reads, so a marked
// step is never the producer's move: one he sent back is nobody's until he withdraws the mark or puts up a version himself. A caller that hands in no marks gets the bar as it was.
export function railFor(steps:RailStep[],shots:{id:string;title:string}[],marks:readonly {step:string}[]=[]):Rail{
 const marked=new Set(arr(marks).flatMap(mark=>{const id=obj(mark).step;return typeof id==='string'?[id]:[];}));
 // A prerequisite is settled when it is marked, or approved as more than a draft. The bar never shows a step as open while the spend rule reads it locked.
 // The draft cut opens on each clip's approved 480p draft, as the gate's own check reads it.
 const by=new Map(steps.map(s=>[s.id,s])),settled=(id:string)=>{const d=by.get(id);return !!d&&(d.state==='skipped'||(d.state==='approved'&&!(d.role==='clip'&&tierOf(d.tier)==='draft')));};
 const ready=(s:RailStep,id:string)=>{if(settled(id))return true;const d=by.get(id);return s.role==='draft_cut'&&!!d&&d.role==='clip'&&(d.state==='approved'||!!d.approved_draft_sha256);};
 // A still on a commercial moved to Frames also waits on its shot's 3D frame.
 const opened=(s:RailStep)=>{const frame=s.role==='reference'&&s.shot_id?s.shot_id+':frame':null;return !frame||!by.has(frame)||settled(frame);},open=(s:RailStep)=>Array.isArray(s.depends_on)&&s.depends_on.every(id=>ready(s,id))&&opened(s);
 const cell=(s:RailStep):RailCell=>{const c=carded(s,looked(s)),whose_move=c.whose_move==='producer'&&(s.held===true||marked.has(s.id))?'nobody' as const:c.whose_move;return s.held===true?{...c,whose_move,held:true}:{...c,whose_move};};
 // A shot card stands on its shot's reference cell. One that waits on him is his move there, also while the step is locked behind a step above it, so every card
 // can be cleared before a credit is spent. One he sent back, and one the session still owes, is the session's move. A cell he has settled keeps its look.
 const carded=(s:RailStep,c:RailCell):RailCell=>{
  if(s.role!=='reference')return c;const state=obj(s.card).state,settled=c.look==='approved'||c.look==='not_reviewed_here';
  if(state==='waiting')return {...c,look:settled?c.look:'waiting_on_you',whose_move:'owner',card:'waiting'};
  if(c.whose_move==='owner')return c;
  if(state==='changes_requested')return settled?{...c,card:'sent_back'}:{...c,look:'changes_requested',whose_move:'producer',card:'sent_back'};
  return s.card_required===true&&state===undefined&&!settled?{...c,look:c.look==='locked'?'with_producer':c.look,whose_move:'producer',card:'to_come'}:c;
 };
 // He sent the current version back when the latest word on any of its criteria is a request for changes.
 const sentBack=(s:RailStep)=>{const latest=new Map<string,unknown>();for(const raw of arr(s.decisions)){const said=obj(raw);for(const scope of arr(said.scopes))if(typeof scope==='string')latest.set(scope,said.decision);}return [...latest.values()].includes('changes_requested');};
 const looked=(s:RailStep):RailCell=>{
  const tier=tierOf(s.tier),base={id:s.id,title:s.title,role:s.role,shot_id:s.shot_id??null,state:s.state,tier,historic:s.historic===true};
  // A version the session withdrew is back with the producer. A blocked step moves to whoever can clear it: the owner when a version waits on him and
  // everything above is settled, so what holds it is his own; the producer when a retake is open; nobody while a step above still has to be settled.
  if(s.state==='review')return s.withdrawn?{...base,look:'with_producer',whose_move:'producer'}:{...base,look:'waiting_on_you',whose_move:'owner'};
  if(s.state==='ready')return open(s)?{...base,look:'with_producer',whose_move:'producer'}:{...base,look:'locked',whose_move:'nobody'};
  if(s.state==='upload_needed')return {...base,look:'with_producer',whose_move:'producer'};
  if(s.state==='changes_requested')return {...base,look:'changes_requested',whose_move:open(s)?'producer':'nobody'};
  if(s.state==='approved')return s.role==='clip'&&tier==='draft'?{...base,look:'draft_approved',whose_move:'producer'}:{...base,look:'approved',whose_move:'nobody'};
  if(s.state==='skipped')return {...base,look:'not_reviewed_here',whose_move:'nobody'};
  // A version he sent back with a must-fix pin is held by that pin, so its step reads blocked. Unless the move is his, it is drawn as what he did: changes requested.
  if(s.state==='blocked'){const whose_move=!open(s)?'nobody' as const:s.awaiting_decision?'owner' as const:'producer' as const;return {...base,look:whose_move!=='owner'&&sentBack(s)?'changes_requested':'blocked',whose_move};}
  return {...base,look:'locked',whose_move:'nobody'};
 };
 const placed=new Set<string>(),one=(id:string)=>{const s=by.get(id);if(!s||placed.has(id))return null;placed.add(id);return cell(s);},present=(ids:string[])=>ids.flatMap(id=>one(id)||[]);
 const lead=present(['script','scene','voice','animatic']),named=new Set<string>(),columns=shots.filter(shot=>!named.has(shot.id)&&!!named.add(shot.id)).map(shot=>{const frame=one(shot.id+':frame');return {id:shot.id,title:shot.title,...(frame?{frame}:{}),reference:one(shot.id+':reference'),clip:one(shot.id+':clip')};}),tail=present(['music','endcard','draft_cut','final']);
 const other=steps.filter(s=>!placed.has(s.id)).flatMap(s=>one(s.id)||[]),cells=[...lead,...columns.flatMap(c=>[c.frame,c.reference,c.clip].filter((x):x is RailCell=>!!x)),...tail,...other];
 return {lead,shots:columns,tail,other,cells,counts:{approved:cells.filter(c=>c.look==='approved').length,not_reviewed_here:cells.filter(c=>c.look==='not_reviewed_here').length,waiting_on_you:cells.filter(c=>c.whose_move==='owner').length,total:cells.length}};
}
