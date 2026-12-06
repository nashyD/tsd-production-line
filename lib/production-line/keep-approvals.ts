// KEEP APPROVALS. The owner, 2026-10-16, after a new voice re-opened nine clips that were already approved and each had to be approved again by hand.
// Each clip records the voice it was made against, so approving a new voice sets every clip's approval aside, and today each one comes back only by a session
// offering the same bytes again and his tap on each. Here one tap of his keeps them: each clip whose file is the very file he approved, with nothing changed
// beneath it but the voice he has since approved, gets his approval again, as he left it. Two cases are kept alike:
//  - the approved version is still the clip's current version, standing on the old voice: the same bytes are placed again against today's inputs, as a
//    session's offer of the identical file would place them, and his approval is written on that new version;
//  - a session already offered the identical file again and it waits on him: his approval is written on it.
// Each kept approval names the version and the decisions it was kept from, carries his own earlier ticks (watched, heard) and covers every criterion, so it
// reads exactly as the approval he gave those bytes. The draft cut and the full cut are never kept this way: their files hold the voice itself.
// A clip he has said anything on since, sent back, or that waits on a different file, is left to him. Nothing is decided for him: the card lists what one tap
// keeps, he can untick any, and the tap is his.
import {nodes,nodeFor,versionFor,dependencies,inputsHold,inputsNow,clipInputsOf,inputStep,statusFor,checkApproval,setAside,retiredSteps,RuleError,LINE_LIMITS,type Line,type Version,type Decision,type Availability,type Node} from './model';
import type {OwnerUpload} from './candidates';

// The inputs a kept approval may step over. A clip's picture and sound are its own file; the voice step is the proof it was made beside.
export const KEEP_ACROSS:readonly string[]=['voice'];
// 2026-10-20: the owner re-approved the scene and animatic for a branch fix on two shots, and six stills he had approved, untouched, read
// "Upstream inputs changed". A still's pixels are its own file, and before Frames the scene and animatic are the layout it was checked against, so a
// still steps over those two as a clip steps over the voice. The card says which, and he can untick any still that should follow the new layout.
// On one Animatic a clip stands on the Animatic where it stood on the Voice, so it steps over the Animatic as it stepped over the voice.
export const KEEP_ACROSS_BY_ROLE:Readonly<Record<string,readonly string[]>>={clip:[...KEEP_ACROSS,'animatic'],reference:['scene','animatic']};
const acrossFor=(node:Node):readonly string[]=>KEEP_ACROSS_BY_ROLE[node.role]||[];
// An input placed again with the very same bytes, as a kept still is, is no change to what was made from it.
export const sameBytes=(line:Line,was:Record<string,string|null>,now:Record<string,string|null>,id:string)=>{const a=was[id],b=now[id];if(!a||!b)return false;const va=line.versions.find(v=>v.id===a),vb=line.versions.find(v=>v.id===b);return !!va&&!!vb&&va.hash===vb.hash;};
// draft is there for a kept 1080p final whose approved 480p draft beneath went stale only by the voice: that draft's same bytes are placed again first, with
// his approval kept, so the gate reads the clip's draft approved and a new final can be checked over it (2026-10-16).
export type KeptDraft={from_version_id:string;from_number:number;decision_ids:string[]};
export type Keepable={step:string;title:string;version_id:string;number:number;from_version_id:string;from_number:number;decision_ids:string[];tier:'draft'|'final'|null;placed:boolean;changed:string[];draft?:KeptDraft};
export type Kept={step:string;version:Version;placed:boolean;from_version_id:string;decision:Decision;draft?:{version:Version;from_version_id:string;decision:Decision}};

type Extras={tier?:unknown;withdrawn_at?:unknown;beside?:unknown};
const extras=(line:Line,id:string):Extras|undefined=>line.candidates?.[id] as Extras|undefined;
const tierOf=(line:Line,id:string):'draft'|'final'|null=>{const t=extras(line,id)?.tier;return t==='draft'||t==='final'?t:null;};
const besideOf=(line:Line,id:string):boolean=>!!extras(line,id)?.beside;
const spoke=(line:Line,v:Version)=>line.decisions.some(d=>d.version_id===v.id&&d.hash===v.hash&&!setAside(d));
// What a version recorded, as the rules read it today: once a commercial is on Frames the Scene and Animatic names are left out.
export const recordedNow=(line:Line,recorded:Record<string,string|null>)=>{const retired=retiredSteps(line);return retired.length?Object.fromEntries(Object.entries(recorded).filter(([id])=>!retired.includes(id))):recorded;};
export function changedBetween(was:Record<string,string|null>,now:Record<string,string|null>):string[]{
 const keys=new Set([...Object.keys(was),...Object.keys(now)]);
 return [...keys].filter(k=>Object.prototype.hasOwnProperty.call(was,k)!==Object.prototype.hasOwnProperty.call(now,k)||was[k]!==now[k]).sort();
}
// His approval of one version: his latest word on every criterion of the step is an approval. Returns the decisions that carry it, or null.
export function approvalOf(line:Line,node:Node,v:Version):Decision[]|null{
 const latest=new Map<string,Decision>();for(const d of line.decisions)if(d.version_id===v.id&&d.hash===v.hash&&!setAside(d))for(const scope of d.scopes)latest.set(scope,d);
 if(!node.scopes.length||!node.scopes.every(scope=>latest.get(scope)?.decision==='approved'))return null;
 return [...new Set(node.scopes.map(scope=>latest.get(scope)!))];
}

// One clip kept, applied to the line given. Throws when the clip would not read approved, so a trial on a copy says whether the card may offer it.
// The same bytes as an earlier version, placed again at the top of the step against today's inputs, at that version's tier.
export function placeAgain(line:Line,available:Availability,node:Node,source:Version,actor:string,now:string,newId:()=>string):Version{
 const vid=newId();
 const version:Version={id:vid,node_id:node.id,number:line.versions.filter(v=>v.node_id===node.id).length+1,asset_id:newId(),name:source.name,hash:source.hash,size:source.size,mime:source.mime,duration_ms:source.duration_ms,input_versions:{...dependencies(line,node),...clipInputsOf(source.input_versions)},created_at:now,created_by:actor};
 // A still lifted from a clip's frame keeps its inspection on the copy, so his page still says which frame of which clip it is. So does an end card made from
 // one. The copy carries no job of its own, so the meter counts that job once, on the file that named it.
 const lifted=line.candidates?.[source.id]?.producer_review,record:OwnerUpload={via:'owner',tier:tierOf(line,source.id),withdrawn_at:null,placed_from:{version_id:source.id,sha256:source.hash},...(lifted?.operation==='frame_from_clip'||lifted?.operation==='endcard_from_frame'?{producer_review:lifted}:{})};
 line.versions.push(version);line.current[node.id]=vid;(line.candidates??={})[vid]=record;available[version.asset_id]=true;
 return version;
}
// His approval written again on target, with the ticks of the decisions it is kept from.
function keepDecision(line:Line,available:Availability,node:Node,target:Version,from:Version,decisionIds:readonly string[],actor:string,now:string,id:string):Decision{
 const approving=decisionIds.map(d=>line.decisions.find(x=>x.id===d)).filter((d):d is Decision=>!!d);
 if(approving.length!==decisionIds.length)throw new RuleError(409,'The approval of '+node.title+' v'+from.number+' changed. Reload the page.');
 const watched=approving.every(d=>d.watched_entire===true),heard=approving.every(d=>d.heard_audio===true);
 checkApproval(line,target,[...node.scopes],available,{watched_entire:watched,heard_audio:heard});
 const decision:Decision={id,version_id:target.id,hash:target.hash,decision:'approved',scopes:[...node.scopes],note:'',actor,created_at:now,watched_entire:watched,heard_audio:heard,input_versions:{...target.input_versions},kept:{version_id:from.id,decision_ids:[...decisionIds]}};
 line.decisions.push(decision);
 return decision;
}
function keepOne(line:Line,available:Availability,k:Keepable,actor:string,now:string,id:string,newId:()=>string):Kept{
 const node=nodeFor(line,k.step),cur=versionFor(line,k.version_id),from=versionFor(line,k.from_version_id);
 // The draft first, so the final placed after it stands over a draft approved on today's inputs.
 let draft:Kept['draft'];
 if(k.draft){const source=versionFor(line,k.draft.from_version_id),version=placeAgain(line,available,node,source,actor,now,newId);draft={version,from_version_id:source.id,decision:keepDecision(line,available,node,version,source,k.draft.decision_ids,actor,now,id+'d')};}
 const target=k.placed?placeAgain(line,available,node,from,actor,now,newId):cur;
 const decision=keepDecision(line,available,node,target,from,k.decision_ids,actor,now,id);
 return {step:node.id,version:target,placed:k.placed,from_version_id:from.id,decision,...(draft?{draft}:{})};
}

// What one tap would keep, for the card and for the server alike, in the order of the plan.
export function keepableApprovals(line:Line,available:Availability):Keepable[]{
 const all=nodes(line),out:Keepable[]=[];
 for(const node of all){
  const across=acrossFor(node);if(!across.length||!node.depends_on.some(id=>across.includes(id)))continue;
  const cur=line.versions.find(v=>v.id===line.current[node.id]&&v.node_id===node.id);if(!cur||!available[cur.asset_id])continue;
  if(extras(line,cur.id)?.withdrawn_at||besideOf(line,cur.id))continue;
  const status=statusFor(line,node.id,available);if(status.state==='approved'||status.state==='skipped'||status.state==='changes_requested')continue;
  let from:Version|null=null,placed=false,changed:string[]=[],was:Record<string,string|null>={},now:Record<string,string|null>={};
  const own=approvalOf(line,node,cur);
  if(own){from=cur;placed=true;was=recordedNow(line,cur.input_versions);now=inputsNow(line,node,was);changed=changedBetween(was,now);}
  else{
   // A session offered the same file again: it waits on him, stands on today's inputs, he has said nothing on it, and the last version he decided at this
   // step holds the same bytes at the same tier and has his approval.
   if(status.state!=='review'||!inputsHold(line,cur.input_versions,node)||spoke(line,cur))continue;
   const before=line.versions.filter(v=>v.node_id===node.id&&v.number<cur.number&&!besideOf(line,v.id)&&spoke(line,v)).sort((a,b)=>b.number-a.number)[0];
   if(!before||before.hash!==cur.hash||tierOf(line,before.id)!==tierOf(line,cur.id)||!approvalOf(line,node,before))continue;
   from=before;was=recordedNow(line,before.input_versions);now=recordedNow(line,cur.input_versions);changed=changedBetween(was,now);
  }
  // Every change beneath it is one this step may step over, or the same bytes placed again, and each of those inputs now carries his approval.
  if(!changed.length||changed.some(id=>!(across.includes(id)||sameBytes(line,was,now,id))||statusFor(line,inputStep(id),available).state!=='approved'))continue;
  // A 1080p final is only as good as the 480p draft beneath it: the gate reads that draft, and wants it approved on today's inputs before any new final is
  // checked. Where his approved draft went stale by the voice alone, it is kept too, placed again beneath the final, which is then placed again over it.
  let draft:KeptDraft|undefined;
  if(tierOf(line,from.id)==='final'){
   const below=line.versions.filter(v=>v.node_id===node.id&&v.number<cur.number&&!besideOf(line,v.id)&&tierOf(line,v.id)==='draft').sort((a,b)=>b.number-a.number)[0];
   const ok=below?approvalOf(line,node,below):null,moved=below?changedBetween(recordedNow(line,below.input_versions),inputsNow(line,node,below.input_versions)):[];
   const belowWas=below?recordedNow(line,below.input_versions):{},belowNow=inputsNow(line,node,belowWas);
   if(below&&ok&&moved.length&&moved.every(id=>(across.includes(id)||sameBytes(line,belowWas,belowNow,id))&&statusFor(line,inputStep(id),available).state==='approved')){draft={from_version_id:below.id,from_number:below.number,decision_ids:ok.map(d=>d.id)};placed=true;}
  }
  const item:Keepable={step:node.id,title:node.title,version_id:cur.id,number:cur.number,from_version_id:from.id,from_number:from.number,decision_ids:approvalOf(line,node,from)!.map(d=>d.id),tier:tierOf(line,cur.id),placed,changed,...(draft?{draft}:{})};
  // The definitive test: kept on a copy, the clip reads approved with nothing holding it back. On one Animatic a new animatic re-opens a
  // still and the clip beneath it together, so each approval already offered above it is kept on the copy first, and one tap brings both back.
  try{const trial=structuredClone(line),have={...available};let n=0;for(const above of out)keepOne(trial,have,above,'trial','1970-01-01T00:00:00.000Z','trial',()=>'trial-'+(++n));keepOne(trial,have,item,'trial','1970-01-01T00:00:00.000Z','trial',()=>'trial-'+(++n));if(statusFor(trial,node.id,have).state!=='approved')continue;}catch{continue;}
  out.push(item);
 }
 return out;
}

// His one tap. Each clip he left ticked is named with the version the card showed, so a page that is out of date keeps nothing it did not show him.
export function keepApprovals(line:Line,available:Availability,picks:readonly {step:string;version_id:string}[],actor:string,now:string,eventId:string,newId:()=>string):Kept[]{
 if(!picks.length)throw new RuleError(400,'Tick at least one approval to keep.');
 if(new Set(picks.map(p=>p.step)).size!==picks.length)throw new RuleError(400,'Each step is named once.');
 const offer=new Map(keepableApprovals(line,available).map(k=>[k.step,k]));
 const items=picks.map(p=>{const k=offer.get(p.step);if(!k)throw new RuleError(409,'There is nothing to keep at '+p.step.slice(0,120)+' now. Reload the page. Nothing was kept.');if(k.version_id!==p.version_id)throw new RuleError(409,k.title+' changed since the page showed it. Reload the page. Nothing was kept.');return k;});
 const placing=items.reduce((n,k)=>n+(k.placed?1:0)+(k.draft?1:0),0);
 if(line.versions.length+placing>LINE_LIMITS.versions)throw new RuleError(422,'Archive review history with the producer before keeping these: the record has room for '+Math.max(0,LINE_LIMITS.versions-line.versions.length)+' more versions and keeping them needs '+placing+'. Nothing was kept.');
 // Kept in the order of the plan, so a still is kept before the clip beneath it.
 const have={...available},order=new Map(nodes(line).map((node,i)=>[node.id,i]));items.sort((a,b)=>(order.get(a.step)??0)-(order.get(b.step)??0));
 return items.map((k,i)=>keepOne(line,have,k,actor,now,eventId+'.k'+(i+1),newId));
}
