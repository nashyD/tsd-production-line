import {RuleError} from '../../lib/production-line/model';
import type {ImportPlan} from '../../lib/production-line/import-plan';
import {openActs} from './acts-store';
import {stagedRow} from './staged-store';

// IMPORTS ON HIS WORD. A hand-off that carries a person's words, a receipt or provider figures waits, staged on the Site by
// the session's link, for his Import tap. When he says in the session's chat to import it, the session asks for commit_import with his words, and the Site
// opens that one staged plan to the link that staged it for a day. The link then records exactly what the plan lists, the way the Import page does, and
// nothing else: every record is held here to an item of that plan by its external ID and its own words or bytes. Nothing recorded this way approves anything.
export const IMPORT_OPEN_MS=24*3600000;
const sha256Hex=async(text:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
type Obj=Record<string,unknown>;
const items=(v:unknown):Obj[]=>Array.isArray(v)?v.filter((x):x is Obj=>!!x&&typeof x==='object'&&!Array.isArray(x)):[];
const trimmed=(v:unknown)=>typeof v==='string'?v.trim():null;

// What his word opens: the staged hand-off by its name, read as staged, with the hash of its plan. Refused when nothing of that name is staged.
export async function stagedForWord(projectId:string,name:unknown):Promise<{name:string;plan_sha256:string;staged_by:string;files:number;records:number}>{
 if(typeof name!=='string'||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(name))throw new RuleError(400,'Name the staged hand-off by its folder name');
 const row=await stagedRow(projectId,name);if(!row)throw new RuleError(404,'No hand-off of that name is staged for this commercial. The session\'s link stages it first; tsdpl status says when.');
 if(await sha256Hex(row.plan_text)!==row.plan_sha256)throw new RuleError(409,'The staged plan does not match its own hash. Hand it over again.');
 let plan:Obj;try{plan=JSON.parse(row.plan_text) as Obj;}catch{throw new RuleError(409,'The staged plan cannot be read. Hand it over again.');}
 return {name,plan_sha256:row.plan_sha256,staged_by:row.staged_by,files:items(plan.files).length,records:items(plan.human_receipts).length+items(plan.feedback).length+items(plan.provider_observations).length};
}
// The open imports of one commercial for one link: each staged plan his word opened, still staged under the hash it had then, by that link.
async function opened(projectId:string,caller:string,now:number):Promise<{name:string;request_id:string;plan:ImportPlan}[]>{
 const out=[];
 for(const act of await openActs(projectId,'commit_import',new Date(now-IMPORT_OPEN_MS).toISOString())){
  const name=act.body.name,row=typeof name==='string'?await stagedRow(projectId,name):null;
  if(!row||row.staged_by!==caller||row.plan_sha256!==act.result.plan_sha256)continue;
  try{out.push({name:row.name,request_id:act.request_id,plan:JSON.parse(row.plan_text) as ImportPlan});}catch{/* Not readable: it opens nothing. */}
 }
 return out;
}
// Whether one record a link sends is an item of a plan his word opened: the same external ID, and the same kind, bytes and name, or the same words.
function listed(plan:ImportPlan,b:Obj):boolean{
 const p=plan as unknown as Obj,id=b.external_id;if(typeof id!=='string'||!id)return false;
 if(b.action==='record_source')return items(p.files).some(f=>f.external_id===id&&f.kind===b.kind&&f.sha256===b.sha256&&f.size_bytes===b.size_bytes&&f.name===b.name);
 if(b.action==='record_source_claim')return items(p.human_receipts).some(r=>r.external_id===id&&trimmed(r.verbatim)===b.verbatim&&trimmed(r.reported_approver)===b.reported_approver);
 if(b.action==='source_note')return items(p.feedback).some(r=>r.external_id===id&&trimmed(r.verbatim)===b.text&&trimmed(r.reported_by)===b.reported_by);
 if(b.action==='record_provider_observation')return items(p.provider_observations).some(r=>r.external_id===id&&r.provider===b.provider&&r.job_id===b.job_id&&trimmed(r.account_ref)===b.account_ref);
 return false;
}
// The import his word opened that this record belongs to, or null.
export async function importOnWord(projectId:string,caller:string,b:Obj,now=Date.now()):Promise<{name:string;request_id:string}|null>{
 for(const open of await opened(projectId,caller,now))if(listed(open.plan,b))return {name:open.name,request_id:open.request_id};
 return null;
}
// The bytes of a source this link recorded under an import his word opened.
export async function sourceOnWord(projectId:string,caller:string,source:{kind:string;name:string;hash:string;size:number;external_id?:string;recorded_by?:string}|undefined,now=Date.now()):Promise<boolean>{
 if(!source||source.recorded_by!==caller||!source.external_id)return false;
 return !!await importOnWord(projectId,caller,{action:'record_source',external_id:source.external_id,kind:source.kind,sha256:source.hash,size_bytes:source.size,name:source.name},now);
}
// Whether his word opened this staged hand-off for the link that staged it, as the link asks after it.
export async function namedOnWord(projectId:string,name:string,caller:string,now=Date.now()):Promise<boolean>{
 return (await opened(projectId,caller,now)).some(open=>open.name===name);
}
