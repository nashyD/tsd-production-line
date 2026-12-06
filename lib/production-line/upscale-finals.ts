// UPSCALED FINALS (release B2). The owner's standing rule Upscaled finals waives the native
// 1080p take for the shots he ticks: there a clip's final may be the 480p draft he approved, upscaled, with nothing new in its picture. Such a final is taken
// on two taps of his, the rule and then one tap on the card that lists every upscaled final waiting on him, which approves each one he leaves ticked.
// A final reaches the card only when all the server can prove holds: his rule covers the shot; the final is the clip's current version, a session's 1080p
// offer made by an upscale job, waiting on him with nothing said on it; its claim names the 480p draft that stands approved beneath it on today's inputs, the
// offered bytes and a window no longer than that draft, and the final runs that window to within a frame; at a face shot the face is within 40 dB of a plain
// scale of his approved frames; and his draft cut, where that rule is on, stands approved. The claims are re-read in full at the tap, so a page out of date
// approves nothing it did not show him. A clip he unticks stays open for his own look. Every other final is watched by him, as it always was.
import {nodes,nodeFor,versionFor,statusFor,inputsHold,setAside,cutDraftOf,RuleError,type Line,type Version,type Decision,type Availability,type Node} from './model';
import {mediaClaimRefusals,isUpscaleJob,type StoredCandidate,type CandidateAmount,type CandidateCheck,type LikenessClaim} from './candidates';
import {rulesOf} from './rules';

export type Acceptable={step:string;title:string;shot_id:string;version_id:string;number:number;sha256:string;duration_ms:number|null;
 draft:{version_id:string;number:number};window:{start_ms:number;end_ms:number};job:{provider:string;model:string;job_id:string;charge:CandidateAmount};
 face:{psnr_milli_db:number}|null;likeness:LikenessClaim|null;checks:{name:string;result:string}[]};
export type Accepted={step:string;version_id:string;decision:Decision};

const stored=(line:Line,id:string):StoredCandidate|null=>{const c=line.candidates?.[id] as StoredCandidate|undefined;return c&&c.via==='relay'?c:null;};
const spoke=(line:Line,v:Version)=>line.decisions.some(d=>d.version_id===v.id&&d.hash===v.hash&&!setAside(d));
const draftCutHolds=(line:Line,available:Availability)=>{const on=(line.rules as Record<string,unknown>|undefined)?.draft_cut;if(!on||typeof on!=='object')return true;const cut=nodes(line).find(n=>n.role==='draft_cut');return !cut||statusFor(line,cut.id,available).state==='approved';};

function acceptableAt(line:Line,available:Availability,node:Node):Acceptable|null{
 const rule=rulesOf(line)?.upscale_finals;if(!rule||node.role!=='clip'||!node.shot_id||!rule.shots.includes(node.shot_id))return null;
 const cur=line.versions.find(v=>v.id===line.current[node.id]&&v.node_id===node.id),c=cur?stored(line,cur.id):null;
 if(!cur||!c||!available[cur.asset_id]||c.tier!=='final'||!isUpscaleJob(c.job)||!c.claims?.upscale||c.withdrawn_at||c.beside||c.held)return null;
 if(statusFor(line,node.id,available).state!=='review'||!inputsHold(line,cur.input_versions,node)||spoke(line,cur))return null;
 const up=c.claims.upscale,draft=cutDraftOf(line,node);
 if(!draft||draft.id===cur.id||draft.hash!==up.from_draft_sha256||!draftCutHolds(line,available))return null;
 if(mediaClaimRefusals(line,node.id,c,{sha256:cur.hash,duration_ms:cur.duration_ms}).length)return null;
 const job=c.job!;
 // Named by its shot: the step's own name says "native clip", which this final is not.
 return {step:node.id,title:line.shots.find(s=>s.id===node.shot_id)?.title||node.title,shot_id:node.shot_id,version_id:cur.id,number:cur.number,sha256:cur.hash,duration_ms:cur.duration_ms,draft:{version_id:draft.id,number:draft.number},window:{...up.window},
  job:{provider:job.provider,model:job.model,job_id:job.job_id,charge:{...job.charge}},face:up.face?{psnr_milli_db:up.face.psnr_milli_db}:null,likeness:c.claims.likeness??null,checks:c.checks.map((k:CandidateCheck)=>({name:k.name,result:k.result}))};
}
// What one tap would approve, for the card and for the server alike, in the order of the plan.
export function acceptableUpscales(line:Line,available:Availability):Acceptable[]{
 return nodes(line).map(node=>acceptableAt(line,available,node)).filter((a):a is Acceptable=>!!a);
}
// His one tap. Each final he left ticked is named with the version and bytes the card showed. All or nothing: one that no longer qualifies stops the save.
// The approval covers every criterion and says it was taken under his waiver, from the draft he approved, with no claim that he watched or heard this file.
export function acceptUpscales(line:Line,available:Availability,picks:readonly {step:string;version_id:string;sha256:string}[],actor:string,now:string,eventId:string):Accepted[]{
 if(!picks.length)throw new RuleError(400,'Tick at least one upscaled final to approve.');
 if(new Set(picks.map(p=>p.step)).size!==picks.length)throw new RuleError(400,'Each step is named once.');
 const rule=rulesOf(line)?.upscale_finals;if(!rule)throw new RuleError(409,'Upscaled finals is off now. Reload the page. Nothing was approved.');
 const offer=new Map(acceptableUpscales(line,available).map(a=>[a.step,a]));
 const items=picks.map(p=>{const a=offer.get(p.step);if(!a)throw new RuleError(409,'There is no upscaled final to approve at '+p.step.slice(0,120)+' now. Reload the page. Nothing was approved.');if(a.version_id!==p.version_id||a.sha256!==p.sha256)throw new RuleError(409,a.title+' changed since the page showed it. Reload the page. Nothing was approved.');return a;});
 return items.map((a,i)=>{
  const node=nodeFor(line,a.step),v=versionFor(line,a.version_id);
  const decision:Decision={id:eventId+'.u'+(i+1),version_id:v.id,hash:v.hash,decision:'approved',scopes:[...node.scopes],note:'',actor,created_at:now,watched_entire:false,heard_audio:false,input_versions:{...v.input_versions},accepted:{rule:'upscale_finals',rule_set_at:rule.set_at,draft_version_id:a.draft.version_id}};
  line.decisions.push(decision);
  if(statusFor(line,node.id,available).state!=='approved')throw new RuleError(422,a.title+' would not read approved. Nothing was approved.');
  return {step:node.id,version_id:v.id,decision};
 });
}
