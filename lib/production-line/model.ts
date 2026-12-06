import {finalBinding,sameFinalBinding,sameFinalExport,finalCutReasons,releaseReasons,type FinalCuts,type FinalBinding} from './final-cut';
import type {EvidenceRegistry} from './evidence';
import type {Operations} from '../../server/production-line/operations';
import type {CandidateRegistry} from './candidates';
import type {Rules} from './rules';
import type {CardRegistry} from './cards';
import type {VoiceBatch} from './voice-batch';
import type {Superseded} from './relayed-records';
export const PILOT_PROJECT = 'pilot';
export type Role = 'script'|'scene'|'voice'|'animatic'|'frame'|'reference'|'clip'|'music'|'endcard'|'draft_cut'|'final';
// opened_by names the steps that open a step without being its inputs: a still waits on its shot's 3D frame before any work starts there, and a new render of
// that frame never makes the still stale. A node with none carries no such key.
export type Node = {id:string; title:string; role:Role; shot_id?:string; depends_on:string[]; opened_by?:string[]; scopes:string[]; instruction:string};
export type Version = {id:string; node_id:string; number:number; asset_id:string; name:string; hash:string; size:number; mime:string; duration_ms:number|null; input_versions:Record<string,string|null>; created_at:string; created_by:string};
// "withdrawn" is the owner taking an approval back: it names the criteria it covers, so each of them reads undecided again.
// relayed is set on a request for changes a producing session relayed from the owner's words in its own chat: who relayed it, when he said it and the request
// that carried it. Such a decision is never an approval and is never shown as his tap. undone_at and undone_by are stamped when he undoes it with one tap.
export type Relayed = {by:string; said_at:string; request_id:string};
// carried is set on an approval of a 3D frame that his move to Frames brought in, where the frame is the very guide his approved still of that shot was
// checked against: it names that still. It is his tap on the move, never a tap on the frame itself, and the page says so.
// kept is set on an approval his one tap kept across a new voice: it names the version of the same bytes he approved
// and the decisions that approved it. It is his tap on the keep card, and it carries the ticks of those decisions.
// restored is set on an approval a session restored on his chat words: the same bytes he approved himself, placed again
// at the top of the step, with his own earlier decisions named and his words quoted (relayed-records.ts). He takes it back like any approval of his.
export type Decision = {id:string; version_id:string; hash:string; decision:'approved'|'changes_requested'|'withdrawn'; scopes:string[]; note:string; actor:string; created_at:string; watched_entire:boolean; heard_audio:boolean; input_versions:Record<string,string|null>;final_binding?:FinalBinding;relayed?:Relayed;undone_at?:string;undone_by?:string;carried?:{still_version_id:string};kept?:{version_id:string;decision_ids:string[]};restored?:{version_id:string;decision_ids:string[];his_words:string;said_at:string;by:string;request_id:string};accepted?:{rule:'upscale_finals';rule_set_at:string;draft_version_id:string}};
// A relayed decision the owner undid stays in the history and is passed over wherever decisions are read to work out how a version stands, so the step reads
// exactly as it did before the session relayed it. Only a decision that carries relayed can be undone. Anything said under that key marks a decision as
// relayed, whatever its form, so a record that was not written by the application is never read as his own tap.
const relayedOf=(d:unknown):boolean=>!!(d as {relayed?:unknown}|null|undefined)?.relayed;
export const undone=(d:unknown):boolean=>{const at=(d as {undone_at?:unknown}|null|undefined)?.undone_at;return relayedOf(d)&&typeof at==='string'&&at.length>0;};
// What every reader of decisions passes over: a relayed decision he undid, and a relayed decision that is anything other than a request for changes. The
// application never writes the second kind, and no reader would count it if it met one, so nothing relayed can ever stand as an approval or as an approval
// taken back. On a line that holds no relayed decision this is false for every decision, and that line reads exactly as it always did.
export const setAside=(d:unknown):boolean=>relayedOf(d)&&((d as {decision?:unknown}).decision!=='changes_requested'||undone(d));
// The relayed decision a version reads sent back on, from the decisions of that one version, oldest first: the newest relayed request for changes that is
// still the latest word on a criterion, when every criterion whose latest word is a request for changes was last decided by a relayed one. Null when nothing
// stands sent back, and when he sent it back himself on any criterion: then it is his own doing and is said as that. An approval of his on some of the
// criteria changes nothing about who sent the rest back, so the page goes on naming the session until his own word, or a new version, settles the step.
export function relayedStanding<T extends {decision?:unknown;scopes?:unknown;relayed?:unknown}>(decisions:readonly T[]):T|null{
 const latest=new Map<string,T>();for(const d of decisions)if(!setAside(d)&&Array.isArray(d.scopes))for(const scope of d.scopes)if(typeof scope==='string')latest.set(scope,d);
 const back=new Set([...latest.values()].filter(d=>d.decision==='changes_requested'));
 return back.size>0&&[...back].every(d=>!!d.relayed)?[...decisions].reverse().find(d=>back.has(d))||null:null;
}
// decision_id is set on a note saved as part of a request for changes: the ID of that decision.
export type Note = {id:string; node_id:string; version_id:string; text:string; blocking:boolean; start_ms:number|null; end_ms:number|null; x:number|null; y:number|null; created_by:string; created_at:string; resolved_at:string|null; resolved_by:string|null; resolution:string|null; decision_id?:string};
// The owner's mark that one early step was not reviewed here, so review can begin at the step a production is really at.
// It is never an approval: it writes no decision and adds no approved criteria. A line that has none carries no skips key.
export type Skip = {id:string; node_id:string; reason:string; created_by:string; created_at:string; withdrawn_at:string|null; withdrawn_by?:string; withdrawn_reason?:string};
export const SKIPPABLE_ROLES:readonly Role[]=['script','scene','voice','animatic'];
// The owner's stop on what sessions may make or offer at the steps it names, in his words. A hold stops sessions only: it is never read by the rules
// below, so it never changes a step's state or what he may do himself. Nothing is deleted when one is lifted. A line that has none carries no holds key.
export type Hold = {id:string; steps:string[]|'all'; reason:string; set_at:string; set_by:string; lifted_at:string|null; lifted_by?:string; lifted_reason?:string};
// A spending cap in the owner's words over the steps it names: so many credits, and optionally so many paid attempts. It is a record. Nothing is
// reserved, no job is opened by it, and it is never read by the rules below. Nothing is deleted when one is ended. A line that has none carries no allocations key.
export type Allocation = {id:string; steps:string[]|'all'; cap:{amount_minor:number;scale:number;unit:'HF'}; attempts:number|null; words:string; set_at:string; set_by:string; ended_at:string|null; ended_by?:string; ended_reason?:string};
// FRAMES. Once he moves a commercial to Frames, each shot has a 3D frame step beside its still, the still waits on that frame, and the
// Scene and Animatic steps leave the plan. Their versions, decisions and notes stay in the record as history, as the files of a removed shot do. A line
// that has not moved carries no frames key and reads exactly as it always did.
export type Frames = {moved_at:string; moved_by:string};
export const framesOn=(line:Pick<Line,'frames'>):boolean=>{const f=line.frames as unknown;return !!f&&typeof f==='object'&&!Array.isArray(f);};
// The steps that leave the plan when a commercial moves to Frames.
export const RETIRED_STEPS:readonly string[]=['scene','animatic'];
// ONE ANIMATIC. The scene and voice steps fold into the Animatic stage, where the whole sequence is easier to judge in one place.
// A commercial on this layout has no Scene and no Voice step: its Animatic asks for the blocking and camera paths and, with speech, the voice, its
// pronunciation and its performance, on the script alone, and stands where Voice stood for the clips and the draft cut. Scene and Voice versions, decisions
// and notes made before the move stay in the record as history, as Frames keeps its retired steps. A commercial on Frames never takes this layout.
export type OneAnimatic={moved_at:string;moved_by:string;his_words:string;said_at:string};
export const oneAnimatic=(line:Pick<Line,'frames'|'one_animatic'>):boolean=>{const o=line.one_animatic as unknown;return !!o&&typeof o==='object'&&!Array.isArray(o)&&!framesOn(line);};
export const ONE_ANIMATIC_RETIRED:readonly string[]=['scene','voice'];
// The steps a commercial's layout has taken out of its plan, whose recorded names no longer count as inputs.
export const retiredSteps=(line:Pick<Line,'frames'|'one_animatic'>):readonly string[]=>framesOn(line)?RETIRED_STEPS:oneAnimatic(line)?ONE_ANIMATIC_RETIRED:[];
// rules are the standing rules the owner turned on for this commercial, and cards are the shot cards its sessions sent with his decisions on them. Neither is read by
// the rules below: no state, reason or approval moves when one is set, sent or decided. A line that has none carries neither key.
// superseded holds the paid files a session recorded without placing them: the job, its charge and the file's hash, at the step it was bought
// for. They count in spend and under caps like any paid file; nothing waits on him for them. A line that has none carries no superseded key.
export type Line = {schema_version:1; project_id:string; revision:number; plan_version:number; owner:string; speech_required:boolean; shots:{id:string;title:string}[]; versions:Version[]; current:Record<string,string>; decisions:Decision[]; notes:Note[]; updated_at:string; source_timestamp:string|null; operations?:Operations;evidence?:EvidenceRegistry;final_cuts?:FinalCuts;skips?:Skip[];candidates?:CandidateRegistry;holds?:Hold[];allocations?:Allocation[];rules?:Rules;cards?:CardRegistry;voice_batches?:VoiceBatch[];voice_batch_active?:{batch_id:string;attempt_id:string};frames?:Frames; one_animatic?:OneAnimatic;superseded?:Superseded[]};
export type Availability = Record<string,boolean>;
// What one commercial's record holds, in one place for the server and for the gate a session reads. A session's files stop at session_versions, so the
// owner's own uploads always have room up to versions. What sessions attach to their files has candidate_bytes of the line_bytes the whole record may take.
// placement_bytes is the most one session file can add: its version and the largest description that passes. The gate reads "full" while less room than that is left.
// card_bytes is the most the cards key may take, and cards_per_shot the most cards one shot holds. A card's own words live outside the record.
export const LINE_LIMITS={versions:300,session_versions:250,candidate_bytes:600000,line_bytes:1500000,placement_bytes:32000,card_bytes:120000,cards_per_shot:8} as const;
export class RuleError extends Error {status:number; constructor(status:number,message:string){super(message);this.status=status;}}
// The words for a request body that was refused. He reads them beside the control he used, so one problem said in the application's own sentence stands
// alone. Anything else names its field, since the sentence would not say where to look.
export function issueWords(issues:readonly {path:readonly PropertyKey[];message:string;code?:string}[]):string{return issues.length===1&&issues[0].code==='custom'?issues[0].message:issues.map(issue=>issue.path.map(String).join('.')+': '+issue.message).join('; ');}
export function seedLine(project_id:string,owner='Owner assignment pending'):Line{return {schema_version:1,project_id,revision:0,plan_version:1,owner,speech_required:true,shots:[],versions:[],current:{},decisions:[],notes:[],updated_at:'',source_timestamp:null};}
export function nodes(line:Line):Node[]{
 const framed=framesOn(line),one=oneAnimatic(line),voiced=line.speech_required?[one?'animatic':'voice']:[];
 const n:Node[]=[
  {id:'script',title:'Script',role:'script',depends_on:[],scopes:['story','exact_words'],instruction:'Save the exact script and acceptance criteria agreed in chat. Check every spoken word, scene and intended action before approving.'},
 ];
 if(!framed&&!one)n.push({id:'scene',title:'3D scene & camera paths',role:'scene',depends_on:['script'],scopes:['blocking','camera_paths'],instruction:'Review every scene, person position and camera move. Upload the complete scene/camera review export; a still cannot demonstrate a camera path.'});
 if(line.speech_required&&!one)n.push({id:'voice',title:'Early voice proof',role:'voice',depends_on:['script'],scopes:['voice','pronunciation','performance'],instruction:'Listen to the exact voice, pronunciations and delivery before generating native speaking clips.'});
 if(one)n.push({id:'animatic',title:'Full animatic',role:'animatic',depends_on:['script'],scopes:['story','timing','blocking','camera_paths',...(line.speech_required?['voice','pronunciation','performance']:[])],instruction:line.speech_required?'Watch the whole film in rough form with its sound: the 3D blocking and every camera move, the timing, and the exact voice, its pronunciations and its delivery. Leave timecoded notes and revise until the complete sequence is approved. No photographic shot reference is unlocked, and no native speaking clip made, before this approval.':'Watch the whole film in rough form: the 3D blocking and every camera move, and the timing. Leave timecoded notes and revise until the complete sequence is approved. No photographic shot reference is unlocked before this approval.'});
 else if(!framed)n.push({id:'animatic',title:'Full animatic',role:'animatic',depends_on:['script','scene',...(line.speech_required?['voice']:[])],scopes:['story','timing','blocking','camera_paths'],instruction:'Watch the whole film in rough form. Leave timecoded notes and revise until the complete sequence is approved. No photographic shot reference is unlocked before this approval.'});
 for(const shot of line.shots){
  // With Frames, each shot's 3D frame comes first: one render from that shot's camera in the 3D set, free, made on the Mac. Its still waits on it.
  if(framed)n.push({id:shot.id+':frame',title:shot.title+' · 3D frame',role:'frame',shot_id:shot.id,depends_on:['script'],scopes:['composition','camera'],instruction:'Check the 3D frame from this shot\'s camera: who and what is in frame, where each stands, the lens and the camera height. Its still is made to match it, and no still is bought before you approve it.'});
  n.push({id:shot.id+':reference',title:shot.title+' · photographic reference',role:'reference',shot_id:shot.id,depends_on:framed?[]:['animatic'],...(framed?{opened_by:[shot.id+':frame']}:{}),scopes:['realism','likeness','composition'],instruction:'Inspect the photographic appearance, face/body likeness and composition. A 3D mannequin or structural render is not a photographic approval.'});n.push({id:shot.id+':clip',title:shot.title+' · native clip',role:'clip',shot_id:shot.id,depends_on:[shot.id+':reference',...voiced],scopes:['motion','continuity',...(line.speech_required?['audio','performance']:[])],instruction:'Watch the entire native clip at normal speed with sound. Check face and body stability, plausible movement, continuity and every audible word.'});
 }
 n.push({id:'music',title:'Music & mix proof',role:'music',depends_on:['script'],scopes:['music','mix'],instruction:'Hear the exact music and representative mix. Check tone, spoken-word clarity and permitted use before final assembly.'},{id:'endcard',title:'End card',role:'endcard',depends_on:['script'],scopes:['copy','brand','call_to_action'],instruction:'Check exact wording, logo, readable contact details and the intended call to action.'});
 // The 480p draft cut is a step while his rule for it is on, and stays one once it holds a version, so its history always reads. Since 2026-10-27 the rule can no
 // longer be turned on (rules.ts), so only a commercial that had it before keeps the step.
 if(draftCutOn(line)||line.versions.some(v=>v.node_id===DRAFT_CUT))n.push({id:DRAFT_CUT,title:'Draft cut · 480p',role:'draft_cut',depends_on:[...line.shots.map(s=>s.id+':clip'),...voiced,'music','endcard'],scopes:['full_picture','full_sound'],instruction:'Watch the whole commercial in 480p with sound: every approved draft in script order, with the voice, music and end card. Your approval opens the 1080p finals. It approves nothing for delivery.'});
 n.push({id:'final',title:'Full cut · final review',role:'final',depends_on:[...(framed?[]:['animatic']),...line.shots.map(s=>s.id+':clip'),'music','endcard'],scopes:['full_picture','full_sound','delivery_spec'],instruction:'Watch the entire exact export with sound, including all transitions and the end card. Internal approval does not approve client delivery or publication.'});return n;
}
// THE 480P DRAFT CUT. Each clip takes its place in the cut by the draft he approved: the newest 480p draft beneath the clip's version, approved by his latest word
// on every criterion and made against today's inputs, or the clip's version itself where that is an approved draft, an approved untagged file or an approved
// final with no draft beneath it. Approving a 1080p final later leaves the draft where it was, so the cut does not go stale for it; a draft sent back, replaced
// or made against changed inputs does change it. A version beside the step, held back or an alternate, was never at the step and is passed over.
export const DRAFT_CUT='draft_cut';
// Whether his draft cut rule is on, read from the record itself so this file loads nothing more when it runs. A rules key that cannot be read is no gate at
// all (the gate refuses it whole), so presence is all this needs.
const draftCutOn=(line:Line):boolean=>{const cut=(line.rules as Record<string,unknown>|undefined)?.draft_cut;return !!cut&&typeof cut==='object'&&!Array.isArray(cut);};
const recordedTier=(line:Line,id:string):'draft'|'final'|null=>{const tier=(line.candidates?.[id] as {tier?:unknown}|undefined)?.tier;return tier==='draft'||tier==='final'?tier:null;};
const besideStep=(line:Line,id:string):boolean=>!!(line.candidates?.[id] as {beside?:unknown}|undefined)?.beside;
function versionApproved(line:Line,node:Node,v:Version):boolean{
 const latest=new Map<string,Decision>();for(const d of line.decisions)if(d.version_id===v.id&&d.hash===v.hash&&!setAside(d))for(const scope of d.scopes)latest.set(scope,d);
 return node.scopes.length>0&&node.scopes.every(scope=>latest.get(scope)?.decision==='approved')&&inputsHold(line,v.input_versions,node);
}
export function cutDraftOf(line:Line,clip:Node):Version|null{
 if(clip.role!=='clip')return null;const current=line.versions.find(v=>v.id===line.current[clip.id]&&v.node_id===clip.id);if(!current)return null;
 if(recordedTier(line,current.id)!=='final')return versionApproved(line,clip,current)?current:null;
 const draft=line.versions.filter(v=>v.node_id===clip.id&&v.number<current.number&&!besideStep(line,v.id)&&recordedTier(line,v.id)==='draft').sort((a,b)=>a.number-b.number).at(-1);
 if(draft&&versionApproved(line,clip,draft))return draft;
 return versionApproved(line,clip,current)?current:null;
}
// Whether a clip lets the draft cut open: it stands approved, or a 1080p final waits above the 480p draft he approved. That is the same test the gate file
// makes of approved_draft_sha256, so the step the Site reads as approved is never one the gate reads as waiting on a clip.
function clipReadyForCut(line:Line,clip:Node,available:Availability,seen:Set<string>):boolean{
 const state=statusFor(line,clip.id,available,seen).state;if(state==='approved'||state==='skipped')return true;
 const draft=cutDraftOf(line,clip);return !!draft&&draft.id!==line.current[clip.id];
}
export function nodeFor(line:Line,id:string){const n=nodes(line).find(n=>n.id===id);if(!n)throw new RuleError(400,'Unknown production step');return n;}
export function versionFor(line:Line,id:string){const v=line.versions.find(v=>v.id===id);if(!v)throw new RuleError(404,'Version not found in this project');return v;}
// Each of the four early steps has its role as its ID, so a mark stored against any other step is never honoured.
export function activeSkip(line:Line,nodeId:string):Skip|undefined{return (SKIPPABLE_ROLES as readonly string[]).includes(nodeId)?line.skips?.find(s=>s.node_id===nodeId&&!s.withdrawn_at):undefined;}
// While a step is marked as not reviewed here its input token is the mark itself, whatever versions exist or arrive at that step.
// Withdrawing the mark changes the token, so work registered under it needs a new version.
// The draft cut is bound to each clip's approved draft in place of the clip's current version, which may be a 1080p final made since.
export function dependencies(line:Line,node:Node):Record<string,string|null>{const cut=node.role==='draft_cut'?nodes(line):null;return {...Object.fromEntries(node.depends_on.map(id=>{const clip=cut?.find(n=>n.id===id&&n.role==='clip');if(clip)return [id,cutDraftOf(line,clip)?.id||null];const skip=activeSkip(line,id);return [id,skip?'skip:'+skip.id:line.current[id]||null];})),...(['scene','animatic','draft_cut','final'].includes(node.role)?{shot_plan:'plan-'+line.plan_version}:{})};}
export function sameInputs(a:Record<string,string|null>,b:Record<string,string|null>){return JSON.stringify(Object.entries(a).sort())===JSON.stringify(Object.entries(b).sort());}
// Whether a version still stands on the inputs that stand today. Once a commercial has moved to Frames no step depends on the Scene or the Animatic, so
// those two names, recorded on stills and full cuts made before the move, are left out of what the version recorded. Nothing approved goes stale with the move.
// On one Animatic the same goes for the Scene and the Voice.
export function inputsHold(line:Line,recorded:Record<string,string|null>,node:Node){
 const retired=retiredSteps(line),kept=retired.length?Object.fromEntries(Object.entries(recorded).filter(([id])=>!retired.includes(id))):recorded;
 return sameInputs(kept,inputsNow(line,node,kept));
}
// A still lifted unchanged from a frame of a clip he approved (frame_from_clip) stands on that clip as well as on its own step's inputs,
// and so does an end card generated from such a frame (endcard_from_frame).
// Its version records the clip under FROM_CLIP and the clip step, with the clip's version, and that input holds while that clip, or a copy of its very
// bytes placed again, stands approved at the clip step. A retake there, his approval taken back, changes asked or a must-fix note on it, or a step it
// stands on no longer approved, leave the still stale, and its approval with it. The plan has no such edge: it is the one version's, so a still made the
// usual way at the same step names no clip.
export const FROM_CLIP='from_clip:';
// The step an input names: a clip a still was lifted from is named under FROM_CLIP.
export const inputStep=(id:string)=>id.startsWith(FROM_CLIP)?id.slice(FROM_CLIP.length):id;
// Whether a version stands approved for a lifted still to rest on, read the way the step's state reads it without its stored files: his latest word on
// every criterion is an approval on today's inputs, nothing at the step is sent back, and each step it stands on does the same with its own current version
// or carries a mark. A chain of lifted stills is followed to its first clip; one that comes back on itself stands on nothing.
const resting=new Set<string>();
function standsApproved(line:Line,node:Node,v:Version):boolean{
 if(resting.has(node.id))return false;resting.add(node.id);
 try{
  const all=nodes(line);
  return versionApproved(line,node,v)&&!sentBack(line,node.id)&&node.depends_on.every(id=>{
   if(activeSkip(line,id)&&!sentBack(line,id))return true;
   const n=all.find(x=>x.id===id),cur=n?line.versions.find(x=>x.id===line.current[id]&&x.node_id===id):undefined;
   return !!n&&!!cur&&versionApproved(line,n,cur)&&!sentBack(line,id);
  });
 }finally{resting.delete(node.id);}
}
export function clipStanding(line:Line,stepId:string):string|null{
 const clip=nodes(line).find(n=>n.id===stepId&&n.role==='clip'),v=clip?line.versions.find(v=>v.id===line.current[clip.id]&&v.node_id===clip.id):undefined;
 return clip&&v&&standsApproved(line,clip,v)?v.id:null;
}
// What a recorded clip input reads as today: the version it names where that version, or a copy of its very bytes placed again, stands approved at the
// clip step; otherwise the version that stands there, or nothing.
function clipNow(line:Line,id:string,was:string|null):string|null{
 const now=clipStanding(line,inputStep(id));if(!now||now===was)return now;
 const a=line.versions.find(v=>v.id===was),b=line.versions.find(v=>v.id===now);return a&&b&&a.hash===b.hash?was:now;
}
const fromClipNow=(line:Line,recorded:Record<string,string|null>):Record<string,string|null>=>Object.fromEntries(Object.entries(recorded).filter(([id])=>id.startsWith(FROM_CLIP)).map(([id,was])=>[id,clipNow(line,id,was)]));
// The clip a version names, as it recorded it. A copy placed again names the same clip, so it goes stale with the clip as the original does.
export const clipInputsOf=(recorded:Record<string,string|null>):Record<string,string|null>=>Object.fromEntries(Object.entries(recorded).filter(([id])=>id.startsWith(FROM_CLIP)));
// The clip step a version was lifted from, if it names one.
export const liftedFrom=(recorded:Record<string,string|null>):string|null=>{const id=Object.keys(recorded).find(k=>k.startsWith(FROM_CLIP));return id?inputStep(id):null;};
// What a version's inputs read as today: its step's own inputs, and the clip a still was lifted from where the version names one.
export function inputsNow(line:Line,node:Node,recorded:Record<string,string|null>):Record<string,string|null>{return {...dependencies(line,node),...fromClipNow(line,recorded)};}
// The inputs a new version records. A still lifted from a clip's frame names that clip too, as its inspection says, and so does an end card generated from one.
export function inputsFor(line:Line,node:Node,review?:{operation:string;source_clip?:{step_id:string;version_id:string}}):Record<string,string|null>{
 const fromFrame=(node.role==='reference'&&review?.operation==='frame_from_clip')||(node.role==='endcard'&&review?.operation==='endcard_from_frame');
 return {...dependencies(line,node),...(fromFrame&&review?.source_clip?{[FROM_CLIP+review.source_clip.step_id]:review.source_clip.version_id}:{})};
}
// The clip a stale still was lifted from, in the words the step's reason gives: "S1 tall · native clip v3".
function clipMoved(line:Line,recorded:Record<string,string|null>):string|null{
 for(const [id,was] of Object.entries(recorded)){if(!id.startsWith(FROM_CLIP)||clipNow(line,id,was)===was)continue;const v=line.versions.find(v=>v.id===was),n=nodes(line).find(n=>n.id===inputStep(id));return (n?.title||inputStep(id))+(v?' v'+v.number:'');}
 return null;
}
// A review that happened here and sent the step back: changes requested on its current version, or an open blocking note.
// A mark never hides it. The step keeps its own state and holds back what waits on it, as at any other step, until a new version or a resolved note settles it.
export function sentBack(line:Line,id:string){
 const v=line.versions.find(v=>v.id===line.current[id]),latest=new Map<string,Decision>();for(const d of line.decisions)if(v&&d.version_id===v.id&&d.hash===v.hash&&!setAside(d))for(const scope of d.scopes)latest.set(scope,d);
 return line.notes.some(n=>n.node_id===id&&n.blocking&&!n.resolved_at)||[...latest.values()].some(d=>d.decision==='changes_requested');
}
// A marked step reports "skipped" unless it is genuinely approved or was sent back here. Its reasons and approved criteria stay its own, so a real approval there follows the normal rules.
export function statusFor(line:Line,id:string,available:Availability,seen=new Set<string>()):{state:string;reasons:string[];approved_scopes:string[]}{
 const own=ownStatus(line,id,available,seen);return own.state!=='approved'&&activeSkip(line,id)&&!sentBack(line,id)?{...own,state:'skipped'}:own;
}
const orMark=(title:string)=>'Approve '+title+' here or mark it as not reviewed here';
function ownStatus(line:Line,id:string,available:Availability,seen:Set<string>):{state:string;reasons:string[];approved_scopes:string[]}{
 if(seen.has(id))throw new RuleError(422,'Production steps contain a dependency cycle');seen=new Set([...seen,id]);const node=nodeFor(line,id);const current=line.current[id];const reasons:string[]=[];
 if((node.role==='final'||node.role==='draft_cut')&&!line.shots.length)reasons.push('Add the exact shot list before final review');
 // A prerequisite is satisfied when it is approved or marked as not reviewed here. A mark stands on its own. At the draft cut a clip is satisfied by the
 // 480p draft he approved, whatever 1080p final is made above it since.
 for(const dep of node.depends_on){const n=nodeFor(line,dep);if(node.role==='draft_cut'&&n.role==='clip'){if(!clipReadyForCut(line,n,available,seen))reasons.push('Approve the 480p draft of '+n.title);}else if(!['approved','skipped'].includes(statusFor(line,dep,available,seen).state))reasons.push('Approve '+n.title);}
 // Once any early step is marked, the final waits until every early step is approved here or marked, so its release record names each step that was not reviewed here.
 // Without a mark this adds nothing: an approved animatic already means the steps before it are approved.
 // A step its opener has not opened takes no first version. One already at the step keeps its own state, so a still that stands keeps standing.
 if(!current)for(const id of node.opened_by||[]){const n=nodeFor(line,id);if(!['approved','skipped'].includes(statusFor(line,id,available,seen).state))reasons.push('Approve '+n.title);}
 if(node.role==='final'){const early=nodes(line).filter(n=>SKIPPABLE_ROLES.includes(n.role));if(early.some(n=>activeSkip(line,n.id)))for(const n of early)if(!node.depends_on.includes(n.id)&&!['approved','skipped'].includes(statusFor(line,n.id,available,seen).state))reasons.push(orMark(n.title));}
 if(!current)return {state:reasons.length?'locked':'ready',reasons,approved_scopes:[]};
 const v=versionFor(line,current);if(!available[v.asset_id])return {state:'upload_needed',reasons:['The complete original file has not been verified in private storage',...reasons],approved_scopes:[]};
 if(!inputsHold(line,v.input_versions,node)){const clip=clipMoved(line,v.input_versions);reasons.push(clip?'Upstream inputs changed: '+clip+', which this '+(node.role==='endcard'?'end card started from':'still was lifted from')+', no longer stands approved (retaken, its approval taken back, sent back, or a step above it changed). '+(node.role==='endcard'?'Make the card again from the clip version that stands approved':'Lift the frame again from the clip version that stands approved'):'Upstream inputs changed; create a version against the current inputs');}
 const open=line.notes.filter(n=>n.node_id===id&&n.blocking&&!n.resolved_at);if(open.length)reasons.push(`${open.length} unresolved blocking note${open.length===1?'':'s'}`);
 if(node.role==='final')reasons.push(...finalCutReasons(line,v,available));
 // On the final the latest decision on this exact export stands for each criterion. An approval counts only under the marks it was made with;
 // a request for changes counts whatever marks were in place then or since, so adding or withdrawing a mark never sets it aside.
 const binding=node.role==='final'?finalBinding(line,v.id):null;
 // The draft cut is watched and heard whole like the full cut: an approval there counts only with both ticks.
 const whole=(d:Decision)=>d.decision==='changes_requested'||(d.watched_entire===true&&d.heard_audio===true);
 const latest=new Map<string,Decision>();for(const d of line.decisions.filter(d=>d.version_id===v.id&&d.hash===v.hash&&!setAside(d)&&(node.role==='draft_cut'?whole(d):node.role!=='final'||(sameFinalExport(d.final_binding,binding)&&whole(d)))))for(const scope of d.scopes)latest.set(scope,d);
 const approved=node.scopes.filter(s=>{const d=latest.get(s);return d?.decision==='approved'&&(node.role!=='final'||sameFinalBinding(d.final_binding,binding));});const rejected=node.scopes.some(s=>latest.get(s)?.decision==='changes_requested');
 return {state:reasons.length?'blocked':rejected?'changes_requested':approved.length===node.scopes.length?'approved':'review',reasons,approved_scopes:approved};
}
// What marking a step as not reviewed here, or withdrawing its mark, would change, found by trying it on a copy of the line.
// The page says this before the owner confirms: what opens, what still waits, what waits again, which current versions will need a new version, and whether the final review or its private release ends.
export function skipPreview(line:Line,nodeId:string,available:Availability){
 const mark=activeSkip(line,nodeId),title=nodeFor(line,nodeId).title,mine=(r:string)=>r==='Approve '+title||r===orMark(title),waiting=(s:{reasons:string[]})=>s.reasons.some(r=>r.startsWith('Approve '));
 const after:Line={...line,skips:mark?line.skips!.map(s=>s===mark?{...s,withdrawn_at:'preview'}:s):[...(line.skips||[]),{id:'preview',node_id:nodeId,reason:'',created_by:'',created_at:'',withdrawn_at:null}]};
 const opens:string[]=[],held:string[]=[],waits:string[]=[],renew:string[]=[];
 for(const n of nodes(line)){
  if(n.id===nodeId)continue;const was=statusFor(line,n.id,available),now=statusFor(after,n.id,available),v=line.versions.find(v=>v.id===line.current[n.id]),on=n.depends_on.includes(nodeId);
  if(on&&v&&!inputsHold(after,v.input_versions,n)&&(!mark||inputsHold(line,v.input_versions,n)))renew.push(n.title+' v'+v.number);
  else if(mark){if(now.state!=='skipped'&&now.reasons.some(mine)&&!was.reasons.some(mine))waits.push(n.title);}
  else if(was.state!=='skipped'&&was.reasons.some(mine)){if(!waiting(now))opens.push(n.title);else if(on)held.push(n.title);}
 }
 const was=statusFor(line,'final',available),now=statusFor(after,'final',available);
 return {withdraw:!!mark,opens,held,waits,renew,ends_final_review:was.approved_scopes.some(s=>!now.approved_scopes.includes(s)),ends_release:(line.final_cuts?.releases||[]).some(r=>!releaseReasons(line,r,was).length&&releaseReasons(after,r,now).length>0)};
}
// What a step takes, in the words its refusal uses. The session tool says the same of a file it will not offer. A script written as Markdown is taken
// and shown as plain text. End cards may also be MP4 visual plates; the full cut carries soundtrack review.
export function mediaTaken(role:Role):string{return role==='script'?'a .txt, .md or .pdf document':role==='endcard'?'a .png, .jpg or .webp image, or a .mp4 video':role==='reference'||role==='frame'?'a .png, .jpg or .webp image':['voice','music'].includes(role)?'a .mp3, .m4a, .wav or .ogg sound file':'a .mp4, .webm or .mov video';}
export function validateMedia(role:Role,mime:string){const ok=role==='script'?['text/plain','text/markdown','application/pdf'].includes(mime):role==='endcard'?(/^image\/(png|jpeg|webp)$/.test(mime)||mime==='video/mp4'):role==='reference'||role==='frame'?/^image\/(png|jpeg|webp)$/.test(mime):['voice','music'].includes(role)?/^audio\/(mpeg|mp4|wav|ogg|webm)$/.test(mime):/^video\/(mp4|webm|quicktime)$/.test(mime);if(!ok)throw new RuleError(422,'The correct file for this step is '+mediaTaken(role)+'.');}
// An endcard decision covers its visual plate only. Voice, clips, other speech video and the full cut retain sound checks.
export const reviewNeedsSound=(role:string,mime:string,speechRequired:boolean)=>/^audio\//.test(mime)||role==='clip'||role==='draft_cut'||role==='final'||(role!=='endcard'&&speechRequired&&/^video\//.test(mime));
export function checkApproval(line:Line,version:Version,scopes:string[],available:Availability,attestation:{watched_entire?:boolean;heard_audio?:boolean}){
 if(line.current[version.node_id]!==version.id)throw new RuleError(409,'This version has been replaced. Review the current version.');
 const node=nodeFor(line,version.node_id);if(!scopes.length||scopes.some(s=>!node.scopes.includes(s)))throw new RuleError(400,'Choose valid review criteria');
 const status=statusFor(line,node.id,available);if(status.reasons.length)throw new RuleError(422,status.reasons.join('. '));
 if(!available[version.asset_id])throw new RuleError(422,'Upload and verify the complete asset first');
 if(/^(video|audio)\//.test(version.mime)&&attestation.watched_entire!==true)throw new RuleError(422,'Confirm that you reviewed the entire exact version');
 const requiresSound=reviewNeedsSound(node.role,version.mime,line.speech_required);
 if(requiresSound&&attestation.heard_audio!==true)throw new RuleError(422,'Confirm that you heard and checked the sound');
}
export function validateNote(v:Version,b:{start_ms?:unknown;end_ms?:unknown;x?:unknown;y?:unknown}){
 const num=(x:unknown)=>x===undefined||x===null||x===''?null:Number(x);const start=num(b.start_ms),end=num(b.end_ms),x=num(b.x),y=num(b.y);
 if(start!==null&&(!Number.isSafeInteger(start)||start<0||v.duration_ms===null||start>v.duration_ms))throw new RuleError(400,'Use a time within the saved media duration');
 if(end!==null&&(start===null||!Number.isSafeInteger(end)||end<start||v.duration_ms===null||end>v.duration_ms))throw new RuleError(400,'Use a valid time range');
 if((x===null)!==(y===null)||(x!==null&&(y===null||!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)))throw new RuleError(400,'Image pins must be inside the image');
 if(x!==null&&!v.mime.startsWith('image/'))throw new RuleError(400,'Pins are available on images');
 if(start!==null&&!/^(video|audio)\//.test(v.mime))throw new RuleError(400,'Timecodes are available on video and audio');
 return {start_ms:start,end_ms:end,x,y};
}
