// Dry-run-first import of an existing production into source evidence. The plan
// is a local manifest of exact files, reported human statements, feedback and
// provider observations. Nothing here can create a review version or decision:
// every step maps to an intake action, and anything missing, conflicting or
// uncertain stays blocked and visible instead of being approximated.
import {evidenceKinds,kindAcceptsMime,sourceMime,sourceTimeBases,observationNeedsUncertainty,unsafeText,STEP_ID_SHAPE,type EvidenceKind,type EvidenceRegistry,type ProviderAmount,type SourceTimeBasis} from './evidence';
import {eventPrefix} from './rollout';

export const IMPORT_PLAN_VERSION=2;
export type PlanFile={external_id:string;path?:string;name:string;mime:string;size_bytes:number;sha256:string;duration_ms?:number|null;kind:EvidenceKind;tier?:number;source_time:string|null;source_time_basis?:SourceTimeBasis;provenance:string;limitations:string;supersedes_external_id?:string|null;related_external_ids?:string[];bytes_verified?:boolean;blocked_reason?:string|null};
export type PlanClaim={external_id:string;subject_external_id:string|null;receipt_external_id:string|null;reported_approver:string;reported_at:string|null;verbatim:string;scopes:string[];exclusions:string;confidence?:string;blocked_reason?:string|null};
export type PlanFeedback={external_id:string;subject_external_id:string|null;reported_by:string;reported_at:string|null;verbatim:string;at_ms:number|null;status?:string;origin_ref?:string|null;recorded_in?:string|null;blocked_reason?:string|null};
export type PlanObservation={external_id:string;provider:string;account_ref:string;job_id:string|null;what:string;state:'completed'|'failed'|'running'|'unknown';charge:(ProviderAmount&{confirmed:boolean})|null;held:ProviderAmount|null;uncertainty:string|null;observed_at:string;receipt_external_id:string|null;output_external_id?:string|null;node_id?:string|null;blocked_reason?:string|null};
export type ImportPlan={schema_version:2;project_id:string;observed_at:string;current_claude_session?:unknown;current_manifest_paths?:string[];owner?:string|null;live_baseline_revision?:number|null;files:PlanFile[];human_receipts:PlanClaim[];feedback:PlanFeedback[];provider_observations:PlanObservation[];unresolved_conflicts?:string[];open_human_gates?:string[];next_action_stated_by_session?:string|null;rollout_enabled?:boolean};
export type StepStatus='present'|'upload_needed'|'new'|'conflict'|'blocked';
export type StepType='source'|'claim'|'note'|'observation';
// reason explains a blocked or conflicting item. warning is something the owner
// should read on an item that still proceeds, such as a link that was left out.
export type PlannedStep={type:StepType;external_id:string;label:string;status:StepStatus;reason:string|null;warning:string|null;event_id:string;server_id:string|null;tier:number};
export type ImportState={line:{project_id:string;revision:number;evidence?:EvidenceRegistry};source_assets:{id:string;available:boolean}[];rollout?:{stage:string}};

const EXTERNAL=/^[a-z0-9][a-z0-9._:-]{2,119}$/,SHA=/^[a-f0-9]{64}$/,MAX_BYTES=100*1024*1024,MAX_MS=14400000,MAX_AMOUNT=1e12,CLOCK_SKEW_MS=300000;
// These mirror the server's own limits so the dry run refuses what a commit would.
const plain=(value:unknown,max:number)=>typeof value==='string'&&!!value.trim()&&value.trim().length<=max&&!unsafeText(value.trim(),max);
const words=(value:unknown,max:number)=>typeof value==='string'&&!!value.trim()&&value.trim().length<=max;
const DATE=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
function iso(value:unknown):value is string {
  const m=typeof value==='string'?DATE.exec(value):null;if(!m) return false;
  const [year,month,day,hour,minute,second]=m.slice(1,7).map(Number);
  return month>=1&&month<=12&&day>=1&&day<=new Date(Date.UTC(year,month,0)).getUTCDate()&&hour<24&&minute<60&&second<60&&!Number.isNaN(Date.parse(value as string));
}
const future=(value:string,now:number)=>Date.parse(value)>now+CLOCK_SKEW_MS;
const onlyKeys=(value:object,allowed:string[])=>Object.keys(value).every(key=>allowed.includes(key));
const amountOk=(a:ProviderAmount|null|undefined)=>a===null||a===undefined||(typeof a==='object'&&Number.isSafeInteger(a.amount_minor)&&a.amount_minor>=0&&a.amount_minor<=MAX_AMOUNT&&Number.isInteger(a.scale)&&a.scale>=0&&a.scale<=6&&/^[A-Z][A-Z0-9_]{1,19}$/.test(a.unit||''));
const label=(value:unknown,max=80)=>String(value??'').slice(0,max);

export async function sha256Hex(bytes:Uint8Array|ArrayBuffer) {
  const digest=await crypto.subtle.digest('SHA-256',bytes as BufferSource);
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}
const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical((value as Record<string,unknown>)[key])])):value;
const same=(a:unknown,b:unknown)=>JSON.stringify(canonical(a??null))===JSON.stringify(canonical(b??null));
// The key names the exact commercial, step, external version and content, so a
// retry repeats one request and a changed item can never reuse another's key.
export async function importEventId(projectId:string,type:StepType,externalId:string,content:unknown) {
  const digest=await sha256Hex(new TextEncoder().encode(JSON.stringify(canonical([projectId,type,externalId,content]))));
  return eventPrefix(projectId)+'imp:'+type+':'+digest.slice(0,40);
}

export function fileProblem(file:PlanFile,now=Date.now()):string|null {
  if(file.blocked_reason) return file.blocked_reason;
  if(!EXTERNAL.test(file.external_id||'')) return 'External version ID is missing or malformed';
  if(!(evidenceKinds as readonly string[]).includes(file.kind)) return 'Unknown source role '+file.kind;
  if(typeof file.name!=='string'||!file.name.trim()||file.name.length>240||/[\/\\\x00-\x1f]/.test(file.name)) return 'File name must be the original base name';
  if(!sourceMime(file.name)||sourceMime(file.name)!==file.mime) return 'File extension is not accepted or does not match its media type';
  if(!kindAcceptsMime(file.kind,file.mime)) return 'Media type does not fit the source role '+file.kind;
  if(!SHA.test(file.sha256||'')) return 'SHA-256 is missing';
  if(!Number.isSafeInteger(file.size_bytes)||file.size_bytes<=0) return 'Byte size is missing';
  if(file.size_bytes>MAX_BYTES) return 'File is larger than the 100 MB source limit';
  if(file.bytes_verified===false) return 'Bytes were not verified when the plan was built';
  if(file.tier!==undefined&&!(Number.isInteger(file.tier)&&file.tier>=0)) return 'Tier must be a whole number';
  if(file.source_time!==null&&!iso(file.source_time)) return 'Source time is not a valid timestamp';
  if(file.source_time!==null&&future(file.source_time,now)) return 'Source time is in the future';
  if(file.source_time_basis!==undefined&&!(sourceTimeBases as readonly string[]).includes(file.source_time_basis)) return 'Unknown source time basis';
  if(!plain(file.provenance,2000)) return 'Provenance must be plain text without URLs, local paths or credentials';
  if(!plain(file.limitations,2000)) return 'Limitations must be plain text without URLs, local paths or credentials';
  if((file.related_external_ids||[]).length>20) return 'A file can link to at most 20 others';
  return null;
}
function claimProblem(claim:PlanClaim,files:Map<string,PlanFile>,blocked:Map<string,string>,now:number):string|null {
  if(claim.blocked_reason) return claim.blocked_reason;
  if(!EXTERNAL.test(claim.external_id||'')) return 'External ID is missing or malformed';
  // A relay or paraphrase is kept as its record file; only the person's own words become a reported decision.
  if(!words(claim.verbatim,2000)) return 'The person\'s own words are not in the plan';
  if(claim.confidence!=='direct_verbatim') return 'Only a statement recorded in the person\'s own words can be imported as a reported decision';
  if(!claim.subject_external_id||!claim.receipt_external_id) return 'A reported decision needs both the exact subject file and the exact receipt file';
  const subject=files.get(claim.subject_external_id),receipt=files.get(claim.receipt_external_id);
  if(!subject||!receipt) return 'Subject or receipt is not in this plan';
  if(blocked.has(subject.external_id)||blocked.has(receipt.external_id)) return 'Subject or receipt file is blocked';
  if(subject.external_id===receipt.external_id||subject.sha256===receipt.sha256) return 'The receipt must be a different file from the one it is about';
  if(receipt.kind!=='approval_receipt') return 'The receipt file must be recorded as an approval receipt';
  if(claim.reported_at!==null&&!iso(claim.reported_at)) return 'The time of the reported decision is not a valid timestamp';
  if(claim.reported_at!==null&&future(claim.reported_at,now)) return 'The time of the reported decision is in the future';
  if(!plain(claim.reported_approver,2000)) return 'Reported approver is missing';
  if(!Array.isArray(claim.scopes)||!claim.scopes.length||claim.scopes.length>20||claim.scopes.some(scope=>!plain(scope,120))) return 'Scopes must be 1 to 20 short plain phrases';
  if(!plain(claim.exclusions,2000)) return 'State what the reported decision did not cover';
  return null;
}
function feedbackProblem(item:PlanFeedback,files:Map<string,PlanFile>,blocked:Map<string,string>,now:number):string|null {
  if(item.blocked_reason) return item.blocked_reason;
  if(!EXTERNAL.test(item.external_id||'')) return 'External ID is missing or malformed';
  if(!item.subject_external_id) return 'Feedback is not bound to an exact file in this plan';
  const subject=files.get(item.subject_external_id);if(!subject) return 'Subject is not in this plan';
  if(blocked.has(subject.external_id)) return 'Subject file is blocked';
  if(!words(item.verbatim,4000)) return 'Verbatim feedback is missing or longer than 4000 characters';
  if(!plain(item.reported_by,160)) return 'Who gave the feedback is not on record';
  if(item.reported_at!==null&&!iso(item.reported_at)) return 'Reported time is not a valid timestamp';
  if(item.reported_at!==null&&future(item.reported_at,now)) return 'Reported time is in the future';
  if(item.at_ms!==null&&(!Number.isSafeInteger(item.at_ms)||item.at_ms<0||item.at_ms>MAX_MS||!/^(video|audio)\//.test(subject.mime))) return 'A playback time needs an audio or video subject and a time within four hours';
  if(item.origin_ref&&!plain(item.origin_ref,200)) return 'Origin reference must be plain text';
  return null;
}
function observationProblem(item:PlanObservation,files:Map<string,PlanFile>,blocked:Map<string,string>,now:number):string|null {
  if(item.blocked_reason) return item.blocked_reason;
  if(!EXTERNAL.test(item.external_id||'')) return 'External ID is missing or malformed';
  if(!item.receipt_external_id) return 'A provider observation needs the receipt document it was read from';
  const receipt=files.get(item.receipt_external_id);if(!receipt) return 'Receipt document is not in this plan';
  if(blocked.has(receipt.external_id)) return 'Receipt document is blocked';
  if(receipt.kind!=='provider_receipt') return 'The receipt document must be recorded as a provider receipt';
  if(item.output_external_id&&(!files.has(item.output_external_id)||blocked.has(item.output_external_id))) return 'Output file is missing or blocked';
  if(item.output_external_id&&item.output_external_id===item.receipt_external_id) return 'The output of a job cannot be its own receipt document';
  if(typeof item.provider!=='string'||!/^[a-z0-9][a-z0-9._-]{1,59}$/.test(item.provider)) return 'Provider name is malformed';
  if(!plain(item.account_ref,160)||!plain(item.what,400)) return 'Account reference and description must be plain text';
  if(item.job_id!==null&&(typeof item.job_id!=='string'||!/^[A-Za-z0-9._:-]{1,160}$/.test(item.job_id))) return 'Job ID must be text or null';
  if(!['completed','failed','running','unknown'].includes(item.state)) return 'Unknown job state';
  if(!amountOk(item.charge)||!amountOk(item.held)||(item.charge&&(typeof item.charge.confirmed!=='boolean'||!onlyKeys(item.charge,['amount_minor','scale','unit','confirmed'])))||(item.held&&!onlyKeys(item.held,['amount_minor','scale','unit']))) return 'Amounts must be whole minor units with a scale and a unit code and nothing else, and a charge must say whether it was confirmed';
  if(!iso(item.observed_at)) return 'Observation time is missing';
  if(future(item.observed_at,now)) return 'Observation time is in the future';
  if(observationNeedsUncertainty(item)&&!item.uncertainty) return 'State in words what is uncertain: the state is unknown, an amount is held, or no charge was positively confirmed';
  if(item.uncertainty&&!plain(item.uncertainty,2000)) return 'Uncertainty must be plain text';
  // The step a charge was for is optional. When it is given it is a step ID, which is all the Site takes.
  if(item.node_id!==undefined&&item.node_id!==null&&!(typeof item.node_id==='string'&&STEP_ID_SHAPE.test(item.node_id))) return 'The step this job was for is named by its ID, such as two:clip';
  return null;
}
// Structural errors make the whole plan unusable; item problems only block that item.
export function planErrors(plan:ImportPlan,projectId:string):string[] {
  const errors:string[]=[];
  if(!plan||typeof plan!=='object') return ['The plan is not a JSON object'];
  if(plan.schema_version!==IMPORT_PLAN_VERSION) errors.push('Unsupported plan version');
  if(plan.project_id!==projectId) errors.push('This plan was built for another commercial');
  if(!iso(plan.observed_at)) errors.push('The plan does not say when the production was observed');
  for(const key of ['files','human_receipts','feedback','provider_observations'] as const) if(!Array.isArray(plan[key])||plan[key].some(item=>!item||typeof item!=='object')) errors.push('Missing or malformed list: '+key);
  if(errors.length) return errors;
  // Every reference is text or null before anything keys on it.
  const text=(value:unknown)=>value===null||value===undefined||typeof value==='string';
  if(plan.files.some(file=>!text(file.supersedes_external_id)||(file.related_external_ids!==undefined&&(!Array.isArray(file.related_external_ids)||file.related_external_ids.some(id=>typeof id!=='string'))))) errors.push('A file names another file in a form that cannot be read');
  if(plan.human_receipts.some(item=>!text(item.subject_external_id)||!text(item.receipt_external_id))||plan.feedback.some(item=>!text(item.subject_external_id))||plan.provider_observations.some(item=>!text(item.receipt_external_id)||!text(item.output_external_id))) errors.push('An item names its file in a form that cannot be read');
  if(errors.length) return errors;
  const seen=new Set<string>();
  for(const [group,items] of [['file',plan.files],['reported decision',plan.human_receipts],['feedback',plan.feedback],['provider observation',plan.provider_observations]] as const) {
    seen.clear();for(const item of items) {if(typeof item.external_id!=='string') {errors.push('A '+group+' has no text ID');continue;}if(seen.has(item.external_id)) errors.push('Duplicate '+group+' ID '+item.external_id);seen.add(item.external_id);}
  }
  return errors;
}
// Files first, then decisions, feedback and provider observations, which all
// point at recorded files.
export async function buildSteps(plan:ImportPlan,state:ImportState,now=Date.now()):Promise<PlannedStep[]> {
  const files=new Map(plan.files.map(file=>[file.external_id,file])),registry=state.line.evidence,available=new Map(state.source_assets.map(asset=>[asset.id,asset.available]));
  const recordedById=new Map((registry?.records||[]).map(source=>[source.id,source])),recordedExternal=(id:string|null|undefined)=>id?recordedById.get(id)?.external_id||null:null;
  // First what each file is on its own: a problem in the plan, or a conflict with
  // what is already recorded. Either one blocks anything that depends on it.
  const blocked=new Map<string,string>(),conflict=new Map<string,string>(),warnings=new Map<string,string[]>(),settled=new Set<string>();
  const warn=(id:string,text:string)=>warnings.set(id,[...(warnings.get(id)||[]),text]);
  for(const file of plan.files) {
    const recorded=registry?.records.find(source=>source.external_id===file.external_id),problem=fileProblem(file,now);
    if(recorded&&(recorded.hash!==file.sha256||recorded.size!==file.size_bytes)) conflict.set(file.external_id,'Already recorded with different bytes. A changed file needs its own version ID.');
    else if(recorded&&recorded.kind!==file.kind) conflict.set(file.external_id,'Already recorded under the source role '+recorded.kind);
    else if(problem&&!(recorded&&available.get(recorded.id))) blocked.set(file.external_id,problem);
    // A file already recorded with these exact bytes stays as it is, whatever happens to the files it points at.
    else if(recorded) settled.add(file.external_id);
    if(conflict.has(file.external_id)) blocked.set(file.external_id,conflict.get(file.external_id)!);
  }
  // A correction can only follow the file it supersedes, so that link is strict.
  // "Related" is a two-way association: when two files name each other, whichever
  // is recorded second carries the link, and a link to a blocked or absent file is
  // left out and reported instead of blocking the file that mentions it.
  const ordered:PlanFile[]=[],placed=new Set<string>(),visiting=new Set<string>();
  // True when following "supersedes" from this file reaches a file that is being placed right now. That file has to
  // come first, so a "related" link never pulls its correction ahead of it; the related link is the one left out.
  const supersedesPending=(file:PlanFile)=>{const seen=new Set<string>();for(let next=file.supersedes_external_id?files.get(file.supersedes_external_id):undefined;next&&!seen.has(next.external_id);next=next.supersedes_external_id?files.get(next.supersedes_external_id):undefined) {if(visiting.has(next.external_id)) return true;seen.add(next.external_id);}return false;};
  const place=(file:PlanFile)=>{
    if(placed.has(file.external_id)||visiting.has(file.external_id)) return;
    visiting.add(file.external_id);
    const prior=file.supersedes_external_id;
    if(prior&&!settled.has(file.external_id)) {
      const target=files.get(prior);
      if(!target) {if(!blocked.has(file.external_id)) blocked.set(file.external_id,'Supersedes '+prior+', which is not in this plan');}
      else if(visiting.has(prior)) {if(!blocked.has(file.external_id)) blocked.set(file.external_id,'Files supersede each other in a cycle');}
      else {
        place(target);
        if(blocked.has(prior)&&!blocked.has(file.external_id)) blocked.set(file.external_id,'Supersedes '+prior+', which is blocked');
        else if(target.kind!==file.kind&&!blocked.has(file.external_id)) blocked.set(file.external_id,'A correction must keep the source role of the file it supersedes');
      }
    }
    for(const related of file.related_external_ids||[]) {const target=files.get(related);if(target&&!visiting.has(related)&&!supersedesPending(target)) place(target);}
    visiting.delete(file.external_id);placed.add(file.external_id);ordered.push(file);
  };
  plan.files.forEach(place);
  const steps:PlannedStep[]=[];
  for(const file of ordered) {
    const recorded=registry?.records.find(source=>source.external_id===file.external_id),problem=blocked.get(file.external_id);
    for(const related of new Set(file.related_external_ids||[])) {
      if(related===file.external_id) warn(file.external_id,'Link to itself left out');
      else if(!files.has(related)) warn(file.external_id,'Link to '+related+' left out: it is not in this plan');
      else if(blocked.has(related)) warn(file.external_id,'Link to '+related+' left out: that file is blocked');
    }
    let status:StepStatus,reason:string|null=null;
    if(conflict.has(file.external_id)) {status='conflict';reason=conflict.get(file.external_id)!;}
    else if(problem) {status='blocked';reason=problem;}
    else if(recorded) {
      status=available.get(recorded.id)?'present':'upload_needed';
      // The stored record is append-only. Say so when the plan now describes it differently.
      const changed=[recorded.name!==file.name&&'name',recorded.source_time!==file.source_time&&'source time',(recorded.source_time_basis||null)!==(file.source_time_basis||null)&&'source time basis',recorded.provenance!==label(file.provenance,2000).trim()&&'provenance',recorded.limitations!==label(file.limitations,2000).trim()&&'limitations',recordedExternal(recorded.supersedes)!==(file.supersedes_external_id||null)&&'superseded file'].filter(Boolean);
      // A link is stored once, on either file of the pair. One the plan names that neither file carries can no longer be added.
      for(const related of new Set(file.related_external_ids||[])) {const other=registry?.records.find(source=>source.external_id===related);if(other&&other.id!==recorded.id&&!blocked.has(related)&&!recorded.related_ids.includes(other.id)&&!other.related_ids.includes(recorded.id)) warn(file.external_id,'The link to '+related+' is in the plan but is not stored on either file; the stored records are unchanged');}
      if(changed.length) warn(file.external_id,'Recorded '+changed.join(', ')+' differ'+(changed.length===1?'s':'')+' from the plan; the stored record is unchanged');
      const own=fileProblem(file,now);if(own) warn(file.external_id,'The plan now marks this file as blocked ('+own+'); its stored bytes are unchanged');
    } else status='new';
    steps.push({type:'source',external_id:file.external_id,label:label(file.name),status,reason,warning:warnings.get(file.external_id)?.join('; ')||null,event_id:await importEventId(plan.project_id,'source',file.external_id,file.sha256),server_id:recorded?.id||null,tier:file.tier||1});
  }
  for(const claim of plan.human_receipts) {
    const recorded=registry?.claims.find(c=>c.external_id===claim.external_id),problem=claimProblem(claim,files,blocked,now);
    const subject=claim.subject_external_id?files.get(claim.subject_external_id):undefined,receipt=claim.receipt_external_id?files.get(claim.receipt_external_id):undefined;
    const differs=recorded&&(recorded.subject_hash!==subject?.sha256||recorded.receipt_hash!==receipt?.sha256||recorded.reported_at!==claim.reported_at||recorded.reported_approver!==label(claim.reported_approver,2000).trim()||!same([...recorded.scopes].sort(),[...new Set((Array.isArray(claim.scopes)?claim.scopes:[]).map(scope=>label(scope,200).trim()))].sort())||recorded.exclusions!==label(claim.exclusions,2000).trim()||(recorded.verbatim||null)!==(label(claim.verbatim,2000).trim()||null));
    steps.push({type:'claim',external_id:claim.external_id,label:label(claim.verbatim),status:differs?'conflict':recorded?'present':problem?'blocked':'new',reason:differs?'Already recorded with different files, words, time, approver, scopes or exclusions; the stored record is unchanged':recorded?null:problem,warning:recorded&&!differs&&problem?'The plan now marks this item as blocked ('+problem+'); the stored record is unchanged':null,event_id:await importEventId(plan.project_id,'claim',claim.external_id,[subject?.sha256,receipt?.sha256,claim.reported_at,claim.reported_approver,claim.scopes,claim.exclusions,claim.verbatim]),server_id:recorded?.id||null,tier:1});
  }
  for(const item of plan.feedback) {
    const recorded=registry?.notes?.find(n=>n.external_id===item.external_id),problem=feedbackProblem(item,files,blocked,now),subject=item.subject_external_id?files.get(item.subject_external_id):undefined;
    const differs=recorded&&(recorded.text!==label(item.verbatim,4000).trim()||recorded.hash!==subject?.sha256||recorded.at_ms!==item.at_ms||(recorded.reported_by||null)!==(label(item.reported_by,200).trim()||null)||(recorded.reported_at||null)!==(item.reported_at||null)||(recorded.origin_ref||null)!==(label(item.origin_ref,400).trim()||null));
    steps.push({type:'note',external_id:item.external_id,label:label(item.verbatim),status:differs?'conflict':recorded?'present':problem?'blocked':'new',reason:differs?'Already recorded with different words, time, speaker or bytes; the stored record is unchanged':recorded?null:problem,warning:recorded&&!differs&&problem?'The plan now marks this item as blocked ('+problem+'); the stored record is unchanged':null,event_id:await importEventId(plan.project_id,'note',item.external_id,[subject?.sha256,item.verbatim,item.reported_by,item.reported_at,item.at_ms,item.origin_ref]),server_id:recorded?.id||null,tier:1});
  }
  for(const item of plan.provider_observations) {
    const recorded=registry?.provider_observations?.find(o=>o.external_id===item.external_id),problem=observationProblem(item,files,blocked,now),receipt=item.receipt_external_id?files.get(item.receipt_external_id):undefined,output=item.output_external_id?files.get(item.output_external_id):undefined;
    const differs=recorded&&(recorded.job_id!==item.job_id||recorded.state!==item.state||recorded.receipt_hash!==receipt?.sha256||(recorded.output_hash||null)!==(output?.sha256||null)||!same(recorded.charge,item.charge)||!same(recorded.held,item.held)||recorded.provider!==item.provider||recorded.account_ref!==label(item.account_ref,200).trim()||recorded.what!==label(item.what,400).trim()||(recorded.uncertainty||null)!==(label(item.uncertainty,4000).trim()||null)||recorded.observed_at!==item.observed_at);
    steps.push({type:'observation',external_id:item.external_id,label:label(item.job_id||'no job ID')+' · '+label(item.what,60),status:differs?'conflict':recorded?'present':problem?'blocked':'new',reason:differs?'Already recorded with a different job, state, amount, account, description, time or files; the stored record is unchanged':recorded?null:problem,warning:recorded&&!differs&&problem?'The plan now marks this item as blocked ('+problem+'); the stored record is unchanged':null,event_id:await importEventId(plan.project_id,'observation',item.external_id,[item.provider,item.account_ref,item.job_id,item.what,item.state,item.charge,item.held,item.uncertainty,receipt?.sha256,output?.sha256,item.observed_at,...(item.node_id?[item.node_id]:[])]),server_id:recorded?.id||null,tier:1});
  }
  return steps;
}
export const summarize=(steps:PlannedStep[])=>Object.fromEntries((['source','claim','note','observation'] as const).map(type=>[type,Object.fromEntries((['new','upload_needed','present','conflict','blocked'] as const).map(status=>[status,steps.filter(step=>step.type===type&&step.status===status).length]))]));

export type ImportResponse={status:number;json:Record<string,unknown>};
export type ImportIO={
  load():Promise<ImportState>;
  post(body:Record<string,unknown>):Promise<ImportResponse>;
  putSource(sourceId:string,bytes:Uint8Array,mime:string):Promise<ImportResponse>;
  // Exact local bytes for a planned file, or null when they are not at hand.
  bytesFor(file:PlanFile):Promise<Uint8Array|null>;
  // Optional full download of what the server stored, for a byte-for-byte check.
  readSource?(sourceId:string):Promise<Uint8Array|null>;
};
export type StepResult=PlannedStep&{outcome:'recorded'|'uploaded'|'recorded_and_uploaded'|'unchanged'|'planned'|'skipped'|'failed';detail:string|null};
// How many records of each type one commercial holds before the Site refuses the next. These mirror the Site's own limits.
export const CAPACITY:Readonly<Record<StepType,number>>={source:300,claim:300,note:1000,observation:1000};
const STEP_TYPES=['source','claim','note','observation'] as const,capacityNoun:Record<StepType,string>={source:'files',claim:'reported decisions',note:'feedback notes',observation:'provider observations'};
// saved: recorded for the commercial now. adding: what this run would still record. With expecting, the request IDs a dry run of this exact plan and
// files said it would record, only those are counted. Without it every new item is, which is the most it could be and is known before any byte is read.
export type Capacity=Record<StepType,{saved:number;adding:number;limit:number}>;
export function capacityOf(steps:PlannedStep[],state:ImportState,maxTier=Infinity,expecting?:ReadonlySet<string>|null):Capacity {
  const registry=state.line.evidence,saved:Record<StepType,number>={source:registry?.records.length||0,claim:registry?.claims.length||0,note:registry?.notes?.length||0,observation:registry?.provider_observations?.length||0};
  return Object.fromEntries(STEP_TYPES.map(type=>[type,{saved:saved[type],adding:steps.filter(step=>step.type===type&&step.status==='new'&&step.tier<=maxTier&&(!expecting||expecting.has(step.event_id))).length,limit:CAPACITY[type]}])) as Capacity;
}
// The first limit this plan would pass, in words, or null when it fits.
export function capacityProblem(capacity:Capacity):string|null {
  const over=STEP_TYPES.find(type=>capacity[type].saved+capacity[type].adding>capacity[type].limit);if(!over) return null;
  const {saved,adding,limit}=capacity[over];
  return 'This import would pass the limit of '+limit+' '+capacityNoun[over]+' for one commercial: '+saved+' are saved and this plan adds '+adding+'. Nothing was sent. Hand over fewer, or export the history and ask for more room.';
}
// writes counts the saves the Site answered to this run. When two runs of one plan overlap and a request had to be sent again, both can count the same save.
// unconfirmed: null, or why the one read that confirms a run with several uploads at once could not be made. The report is still whole: every item is as
// the Site answered it, and the files it answered as stored are counted from those answers.
export type ImportReport={project_id:string;committed:boolean;stage:string|null;revision_before:number;revision_after:number;writes:number;results:StepResult[];summary:ReturnType<typeof summarize>;capacity:Capacity;unconfirmed:string|null};
// What a commit is doing to one item right now, for a page that shows progress. queued: its bytes wait for a free upload.
export type StepPhase='reading'|'recording'|'queued'|'uploading'|'stored';
// onStep is told each item once, as it ends. With several uploads at once the closing read can take a file back that was reported as stored; that one
// item is then told a second time, as failed, with again set, so a reporter that keeps a list replaces the earlier line.
export type ImportOptions={commit:boolean;maxTier?:number;readback?:'state'|'full';onStep?:(result:StepResult,again?:boolean)=>void|Promise<void>;
  // File uploads in flight at once. 1, the default, is the sequential run: each file is recorded, uploaded and read back before the next item starts.
  // Above 1, records are still saved one at a time in plan order while uploads run beside them; see runImport.
  uploads?:number;
  // Most file bytes held for upload at once when uploads is above 1. One file is always let through, however large.
  inFlightBytes?:number;
  // When uploads is above 1, a file of this size or more is uploaded alone: nothing else is on its way while it is. Smaller files go side by side.
  // Uploads sharing a line that is already full are no faster together, and each one takes that much longer, so a large file keeps the line to itself.
  largeUploadBytes?:number;
  // Refuse a commit that would pass a per-commercial limit before anything is sent. Off by default: the Site then refuses the item that passes it.
  refuseOverCapacity?:boolean;
  // The request IDs a dry run of this exact plan and files reported as planned. A commit then counts only those against the limits, so it is refused
  // exactly when that dry run said it would not fit. Without it every new item is counted, whether or not its bytes are at hand.
  expecting?:Iterable<string>;
  onPhase?:(step:PlannedStep,phase:StepPhase,bytes:number)=>void};
export const DEFAULT_IN_FLIGHT_BYTES=256*1024*1024,DEFAULT_LARGE_UPLOAD_BYTES=8*1024*1024;
const isState=(json:Record<string,unknown>):json is Record<string,unknown>&ImportState=>!!json&&typeof json.line==='object'&&json.line!==null&&Array.isArray(json.source_assets);
// One save as the lane sees it. adopted: another run had saved the same item. resent: the request went twice and the Site answered the second as already saved.
type Written={id:string;adopted:boolean;resent:boolean};
// Said on an item whose save had to be sent twice. Which of the two the Site kept is not knowable from here, and it does not matter: it is saved once.
const RESENT='Sent again after the first try got no answer. It is saved once, by that first try or by another run of this plan at the same moment';
const recordedId=(state:ImportState,type:StepType,externalId:string)=>{
  const registry=state.line.evidence;
  return (type==='source'?registry?.records:type==='claim'?registry?.claims:type==='note'?registry?.notes:registry?.provider_observations)?.find(item=>item.external_id===externalId)?.id||null;
};

// A request is sent again, unchanged, only when its failure says nothing was decided: no answer at all, or a gateway that could not reach the Site.
// Any other answer, every 4xx included, is final. send() must build the identical request each time it is called.
export const RETRY_STATUS:ReadonlySet<number>=new Set([0,502,503,504]);
export type RetryOptions={delays?:number[];wait?:(ms:number)=>Promise<void>;onRetry?:(attempt:number,status:number)=>void;stop?:()=>boolean};
export async function sendWithRetry(send:()=>Promise<ImportResponse>,options:RetryOptions={}):Promise<ImportResponse> {
  const delays=options.delays??[1000,3000,9000],wait=options.wait??((ms:number)=>new Promise<void>(resolve=>setTimeout(resolve,ms)));
  for(let attempt=0;;attempt++) {
    let out:ImportResponse|null=null,thrown:unknown;
    try {out=await send();} catch(error) {thrown=error;}
    if((out&&!RETRY_STATUS.has(out.status))||attempt>=delays.length||options.stop?.()) {
      if(!out) throw thrown;
      // An earlier, unanswered copy of this same request is most likely what saved it, so the save is counted as this run's own and marked as sent again.
      // Another run of the same plan saving the same item at that moment gets the same answer; the item then says so, and both runs count the save.
      return attempt&&out.status===200&&out.json.duplicate===true?{status:200,json:{...out.json,duplicate:false,resent:true}}:out;
    }
    options.onRetry?.(attempt+1,out?out.status:0);await wait(delays[attempt]);
  }
}
// The same importer connection with its two writes sent again on those failures only. Reads and local bytes pass through.
export const withRetry=(io:ImportIO,options:RetryOptions={}):ImportIO=>({load:()=>io.load(),bytesFor:file=>io.bytesFor(file),...(io.readSource?{readSource:(id:string)=>io.readSource!(id)}:{}),
  post:body=>sendWithRetry(()=>io.post(body),options),putSource:(id,bytes,mime)=>sendWithRetry(()=>io.putSource(id,bytes,mime),options)});

// With commit false this reads state and local bytes and writes nothing. With
// commit true each new item is one request under its own key, checked against
// the current revision, and re-running after any interruption converges.
//
// uploads above 1 changes how a commit is paced and nothing about what it records. Records are still saved one at a
// time, in plan order, on one lane. A file's bytes are handed to a pool that sends up to that many uploads at once
// while the lane goes on recording; a large file is sent alone, in its turn. The read after every upload is dropped: the Site answers 200 to an upload only
// after it has checked the bytes against the registered SHA-256 and written the row that makes them count, so its
// own reply is the confirmation. An item that points at a file waits for that file's upload and for no other. One
// read at the end confirms every stored file together; if that read cannot be made the report says so and is still returned.
// A later reply from the Site outranks an earlier upload answer: a file it stops reporting as stored is no longer treated as stored.
// Wrap the connection with withRetry for such a run. Without it an upload whose answer is lost is reported failed, and what points at
// that file is recorded only if one fresh read shows the bytes arrived.
export async function runImport(plan:ImportPlan,io:ImportIO,options:ImportOptions):Promise<ImportReport> {
  if(options.maxTier!==undefined&&!(Number.isInteger(options.maxTier)&&options.maxTier>=0)) throw new Error('The tier limit must be a whole number');
  const width=options.uploads??1,budget=options.inFlightBytes??DEFAULT_IN_FLIGHT_BYTES,large=options.largeUploadBytes??DEFAULT_LARGE_UPLOAD_BYTES;
  if(!(Number.isInteger(width)&&width>=1&&width<=16)) throw new Error('Uploads at once must be a whole number from 1 to 16');
  if(!(Number.isFinite(budget)&&budget>0)) throw new Error('The in-flight byte budget must be a positive number');
  if(!(large>0)) throw new Error('The size that counts as a large upload must be a positive number');
  const piped=options.commit&&width>1;
  let state=await io.load();
  const errors=planErrors(plan,state.line.project_id);if(errors.length) throw new Error('Import plan rejected: '+errors.join('; '));
  const stage=state.rollout?.stage||null,revisionBefore=state.line.revision,files=new Map(plan.files.map(file=>[file.external_id,file])),steps=await buildSteps(plan,state),slots:(StepResult|undefined)[]=new Array(steps.length);
  const loaded=state,capacity=capacityOf(steps,state,options.maxTier??Infinity,options.commit&&options.expecting?new Set(options.expecting):null);
  if(options.commit&&options.refuseOverCapacity) {const over=capacityProblem(capacity);if(over) throw new Error(over);}
  // Only records that match the plan can be linked to. A recorded file whose
  // bytes conflict with the plan is never used as a target.
  const ids=new Map<string,string>();for(const step of steps) if(step.type==='source'&&step.server_id&&(step.status==='present'||step.status==='upload_needed')) ids.set(step.external_id,step.server_id);
  // Files whose bytes are stored, or in a dry run would be by the end of it. An item that points at a file needs that file's bytes, in both kinds of run.
  const withBytes=new Set(steps.filter(step=>step.type==='source'&&step.status==='present').map(step=>step.external_id)),planned=new Map(steps.filter(step=>step.type==='source').map((step,index)=>[step.external_id,{...step,index}]));
  let writes=0,closed='',halted:Error|null=null,reporting:Promise<void>=Promise.resolve();
  // landed: recorded in this run, then the commercial closed before the step could finish. unread: saved, but the reply carried no state to read it back from.
  const landed=new Set<PlannedStep>(),unread:PlannedStep[]=[];
  // Files whose upload the Site itself answered as stored and verified. Only a piped run fills it; a sequential run reads state again after each upload.
  const stored=new Set<string>(),available=(sourceId:string|null|undefined)=>!!sourceId&&(stored.has(sourceId)||!!state.source_assets.find(asset=>asset.id===sourceId)?.available);
  // answered: every file the Site answered as stored in this run, which is what the closing read has to confirm. heard: for each of them, how many
  // requests had been started when that answer came. A reply to a request started after it was built by the Site later than the upload, so it outranks
  // the upload's answer: a file that reply does not report as stored is taken out of the stored set, and what points at it is skipped and never sent.
  const answered=new Set<string>(),heard=new Map<string,number>();let asked=0,unheard=false;
  const learn=(next:ImportState,mine:number)=>{state=next;for(const [sourceId,at] of heard) if(at<mine&&!next.source_assets.find(asset=>asset.id===sourceId)?.available) {heard.delete(sourceId);stored.delete(sourceId);}};
  // Files whose save got no definite answer in this run: it may or may not have landed. A file that names one waits for the next run, so their link is never lost.
  const unsure=new Set<string>();
  const phase=(step:PlannedStep,name:StepPhase,bytes=0)=>options.onPhase?.(step,name,bytes);
  type Outcome=[StepResult['outcome'],string|null];
  // The upload pool of a piped run. room() holds the lane back while too many bytes wait in memory. slot() admits uploads in the order they
  // were recorded: small files up to that many at once, a large file only when nothing else is on its way, and nothing beside it until it is done.
  // All of it advances only when an upload or a read finishes, never on a timer, so a window in the background keeps going.
  let active=0,held=0,alone=false;const line:{size:number;go:()=>void}[]=[],space:(()=>void)[]=[],uploading=new Map<string,Promise<void>>(),pending:Promise<void>[]=[];
  const room=async(size:number)=>{while(held>0&&held+size>budget) await new Promise<void>(resolve=>space.push(resolve));held+=size;};
  const release=(size:number)=>{held-=size;for(const wake of space.splice(0)) wake();};
  const admit=()=>{while(line.length) {const next=line[0],big=next.size>=large;if(big?active>0:alone||active>=width) return;line.shift();active++;alone=big;next.go();}};
  const slot=(size:number)=>new Promise<void>(go=>{line.push({size,go});admit();});
  const leave=()=>{active--;alone=false;admit();};
  const CLOSED='The commercial was closed during this run; run again after it reopens',STOPPED=new Error('stopped');
  const finish=async(index:number,step:PlannedStep,[outcome,detail]:Outcome)=>{
    const again=!!slots[index],result:StepResult={...step,outcome,detail:[detail,step.warning].filter(Boolean).join(' · ')||null};slots[index]=result;
    if(!piped) {await options.onStep?.(result,again);return;}
    // Uploads finish in any order, so results are handed over one at a time. A reporter that throws stops the run: the lane
    // records nothing further and no waiting upload is started, while uploads already on their way are heard out and reported.
    reporting=reporting.then(async()=>{try {await options.onStep?.(result,again);} catch(error) {halted??=error instanceof Error?error:new Error(String(error));}});
    await reporting;
  };
  // One write. A revision conflict is retried after reloading, but only if the
  // item is still unrecorded: another run of the same plan may have saved it.
  // A record with this external ID that appeared since the plan was diffed, for
  // example from another run of the same plan. It is adopted only when it is the
  // same item; if it differs, that is a conflict and nothing is written.
  const adopt=async(step:PlannedStep):Promise<string|null>=>{
    if(!recordedId(state,step.type,step.external_id)) return null;
    const fresh=(await buildSteps(plan,state)).find(item=>item.type===step.type&&item.external_id===step.external_id);
    if(!fresh||!fresh.server_id||fresh.status==='conflict'||fresh.status==='blocked') throw new Error(fresh?.reason||'Recorded meanwhile with different content; the stored record is unchanged');
    return fresh.server_id;
  };
  const write=async(step:PlannedStep,body:Record<string,unknown>):Promise<Written>=>{
    const key=step.type==='source'?'source_id':step.type==='claim'?'claim_id':step.type==='note'?'source_note_id':'observation_id';
    const shaky=()=>{if(step.type==='source') unsure.add(step.external_id);};
    phase(step,'recording');
    for(let attempt=0;attempt<4;attempt++) {
      const before=await adopt(step);if(before) return {id:before,adopted:true,resent:false};
      const mine=++asked;let response:ImportResponse;
      try {response=await io.post({...body,project_id:plan.project_id,mode:'pilot',event_id:step.event_id,expected_revision:state.line.revision});} catch(error) {shaky();throw error;}
      if(RETRY_STATUS.has(response.status)) shaky();
      if(response.status===200) {
        writes+=response.json.duplicate?0:1;
        if(isState(response.json)) learn(response.json,mine); else try {const next=++asked;learn(await io.load(),next);} catch(error) {shaky();throw error;}
        return {id:String(response.json[key]||recordedId(state,step.type,step.external_id)),adopted:response.json.duplicate===true,resent:response.json.resent===true};
      }
      // Saved, then closed: the save stands and the run stops; the next run after reopening finds it recorded.
      if(response.json.committed===true) {
        writes++;landed.add(step);unread.push(step);closed=String(response.json.error||'Saved, then the commercial was closed.');
        if(typeof response.json.revision==='number') state={...state,line:{...state.line,revision:response.json.revision}};
        throw new Error(closed);
      }
      // Refused for the whole commercial: nothing was saved, and nothing more is sent.
      if(response.status===403) {closed=String(response.json.error||'The commercial is closed.');throw new Error(closed);}
      if(response.status!==409) throw new Error(String(response.json.error||'HTTP '+response.status));
      const next=++asked;learn(await io.load(),next);
      const after=await adopt(step);if(after) return {id:after,adopted:true,resent:false};
      if(!/changed since it loaded|project changed/i.test(String(response.json.error||''))) throw new Error(String(response.json.error||'HTTP 409'));
    }
    throw new Error('The commercial kept changing while this step was saved');
  };
  // A file's bytes in hand after its record is saved, on their way to being stored.
  type Held={file:PlanFile;bytes:Uint8Array;sourceId:string;adopted:boolean;resent:boolean;ring:string};
  // A file up to and including its record: the checks, a dry run's answer, then the registration. It returns the outcome when the step ends there, or the bytes still to store.
  const prepare=async(step:PlannedStep):Promise<Outcome|Held>=>{
    const file=files.get(step.external_id)!;let ring='',kept=false;
    if(step.status==='present') return ['unchanged',null];
    if(piped) {await room(file.size_bytes);if(halted) {release(file.size_bytes);throw STOPPED;}if(closed) {release(file.size_bytes);return ['skipped',CLOSED];}}
    try {
      phase(step,'reading',file.size_bytes);
      const bytes=await io.bytesFor(file);
      if(!bytes) return ['skipped','Local bytes are not available'];
      if(bytes.byteLength!==file.size_bytes||await sha256Hex(bytes)!==file.sha256) return ['skipped','Local bytes no longer match the plan; rebuild the plan from the current file'];
      if(step.status==='new') {
        if(file.supersedes_external_id&&!ids.has(file.supersedes_external_id)) return ['skipped','The file it supersedes has not been recorded'+(options.commit?'':' and would not be in this run')];
        // A link is stored on this file only when its target is already recorded. A target that comes earlier in the order
        // and is still waiting (no bytes at hand, outside the tier, a failed write) makes this file wait too, so the link is
        // never silently lost. A target that comes later can only be a ring of files naming each other: a two-way link is
        // carried by the later file, and a one-way link in a longer ring is left out here and said out loud.
        const mine=planned.get(step.external_id)!.index,oneWay=[...new Set(file.related_external_ids||[])].filter(id=>planned.get(id)?.status==='new'&&!ids.has(id)&&!(files.get(id)?.related_external_ids||[]).includes(file.external_id));
        const waiting=oneWay.find(id=>planned.get(id)!.index<mine);
        if(waiting) return ['skipped','Its related file '+waiting+' has not been recorded yet; record that one, then run again'];
        // A link is stored once and can never be added later. When the save of a file this one names got no answer, that file may or may not be
        // recorded, so this one waits for the next run and the link between them is kept.
        const waitsOn=[...new Set(file.related_external_ids||[])].find(id=>unsure.has(id));
        if(waitsOn) return ['skipped','The save of its related file '+waitsOn+' got no answer, so the link between them cannot be stored yet; run again'];
        ring=oneWay.map(id=>'Link to '+id+' left out: the files name each other in a ring and this one is recorded first').join('; ');
      }
      // In a dry run the file counts as recorded and stored for the items that depend on it, exactly as a commit would leave it.
      if(!options.commit) {ids.set(step.external_id,step.server_id||'planned:'+step.external_id);withBytes.add(step.external_id);return ['planned',['Would '+(step.status==='new'?'record and upload':'upload'),ring].filter(Boolean).join(' · ')];}
      let sourceId=step.server_id,adopted=false,resent=false;
      if(step.status==='new') {
        const supersedes=file.supersedes_external_id?ids.get(file.supersedes_external_id):null,related=[...new Set((file.related_external_ids||[]).map(id=>ids.get(id)).filter((id):id is string=>!!id))];
        ({id:sourceId,adopted,resent}=await write(step,{action:'record_source',kind:file.kind,name:file.name,mime:file.mime,size_bytes:file.size_bytes,sha256:file.sha256,source_time:file.source_time,...(file.source_time_basis?{source_time_basis:file.source_time_basis}:{}),provenance:file.provenance.trim(),limitations:file.limitations.trim(),related_ids:related,supersedes:supersedes||null,external_id:file.external_id}));
      }
      ids.set(step.external_id,sourceId!);kept=true;
      return {file,bytes,sourceId:sourceId!,adopted,resent,ring};
    } finally {if(piped&&!kept) release(file.size_bytes);}
  };
  // The bytes of a recorded file: upload, confirmation, and what the step amounted to.
  const store=async(step:PlannedStep,{file,bytes,sourceId,adopted,resent,ring}:Held):Promise<Outcome>=>{
    const had=available(sourceId);
    if(!had) {
      phase(step,'uploading',bytes.byteLength);
      let uploaded:ImportResponse;try {uploaded=await io.putSource(sourceId,bytes,file.mime);} catch(error) {unheard=true;throw error;}
      if(uploaded.status===403) {closed=String(uploaded.json.error||'The commercial is closed.');if(step.status==='new'&&!adopted) landed.add(step);throw new Error(closed);}
      if(uploaded.status!==200) {unheard=true;throw new Error(String(uploaded.json.error||'Upload failed with HTTP '+uploaded.status));}
      // Sequential: read everything again. Piped: the upload's own answer is the confirmation, and it has to say so.
      if(!piped) state=await io.load(); else if(uploaded.json.available===true) {stored.add(sourceId);answered.add(sourceId);heard.set(sourceId,asked);}
    }
    if(!available(sourceId)) throw new Error('Stored bytes were not verified after upload');
    phase(step,'stored',bytes.byteLength);
    withBytes.add(step.external_id);
    if(options.readback==='full'&&io.readSource) {const back=await io.readSource(sourceId);if(!back||await sha256Hex(back)!==file.sha256) throw new Error('Downloaded bytes do not match the plan');}
    // Another run of the same plan may have recorded it, stored it, or both, since this run compared.
    const wrote=step.status==='new'&&!adopted;
    return had&&!wrote?['unchanged','Saved meanwhile by another run of this plan']:[wrote?(had?'recorded':'recorded_and_uploaded'):'uploaded',[adopted?'Recorded meanwhile by another run of this plan':'',wrote&&resent?RESENT:'',wrote?ring:''].filter(Boolean).join(' · ')||null];
  };
  // A recorded file whose upload was never started, because the commercial closed or the run was stopped first.
  const parked=(step:PlannedStep,{adopted}:Held):Outcome=>{
    const wrote=step.status==='new'&&!adopted;
    if(closed) return wrote?['recorded',(/^Saved\./.test(closed)?closed:'Saved. '+closed)+' Its bytes were not uploaded; run again after it reopens.']:['skipped',CLOSED];
    return [wrote?'recorded':'skipped','The run was stopped before its bytes were uploaded; run again to upload them.'];
  };
  // In a piped run an item that points at files waits here for those files' uploads, and only for those.
  const settle=async(...externals:(string|null|undefined)[])=>{await Promise.all(externals.map(id=>id?uploading.get(id):undefined));if(halted) throw STOPPED;};
  // An upload that ended without the Site's answer may still have arrived. Before an item is left out for a file that looks unstored, what is saved is read once more.
  const recheck=async(...sourceIds:(string|null|undefined)[])=>{
    if(!unheard||sourceIds.every(sourceId=>!sourceId||available(sourceId))) return;
    unheard=false;const mine=++asked;try {learn(await io.load(),mine);} catch { /* What is known stays as it is, and the item waits for the next run. */ }
  };
  const perform=async(step:PlannedStep):Promise<Outcome|Held>=>{
    if(closed) return ['skipped',CLOSED];
    if(step.tier>(options.maxTier??Infinity)) return ['skipped','Outside the selected tier'];
    if(step.status==='blocked'||step.status==='conflict') return ['skipped',step.reason];
    if(step.type==='source') {const ready=await prepare(step);return Array.isArray(ready)||piped?ready:store(step,ready);}
    if(step.status==='present') return ['unchanged',null];
    let done:Written;
    if(!options.commit) {
      const needs=step.type==='claim'?(({subject_external_id,receipt_external_id})=>[subject_external_id,receipt_external_id])(plan.human_receipts.find(item=>item.external_id===step.external_id)!):step.type==='note'?[plan.feedback.find(item=>item.external_id===step.external_id)!.subject_external_id]:(({receipt_external_id,output_external_id})=>[receipt_external_id,output_external_id||null])(plan.provider_observations.find(item=>item.external_id===step.external_id)!);
      const lacking=needs.filter((id):id is string=>!!id&&!withBytes.has(id));
      return lacking.length?['skipped','Would be skipped: '+lacking.join(', ')+' would not be recorded with its bytes in this run']:['planned','Would record'];
    }
    if(step.type==='claim') {
      const claim=plan.human_receipts.find(item=>item.external_id===step.external_id)!,subject=ids.get(claim.subject_external_id!),receipt=ids.get(claim.receipt_external_id!);
      if(!subject||!receipt) return ['skipped','Its subject or receipt file has not been recorded'];
      if(piped) {await settle(claim.subject_external_id,claim.receipt_external_id);if(closed) return ['skipped',CLOSED];await recheck(subject,receipt);}
      if([subject,receipt].some(sourceId=>!available(sourceId))) return ['skipped','Its subject or receipt file is recorded but its bytes are not stored yet'];
      done=await write(step,{action:'record_source_claim',subject_id:subject,receipt_id:receipt,reported_approver:claim.reported_approver.trim(),reported_at:claim.reported_at,scopes:[...new Set(claim.scopes.map(scope=>scope.trim()))],exclusions:claim.exclusions.trim(),verbatim:claim.verbatim.trim(),external_id:claim.external_id});
    } else if(step.type==='note') {
      const item=plan.feedback.find(entry=>entry.external_id===step.external_id)!,subject=ids.get(item.subject_external_id!);
      if(!subject) return ['skipped','Its subject file has not been recorded'];
      if(piped) {await settle(item.subject_external_id);if(closed) return ['skipped',CLOSED];await recheck(subject);}
      if(!available(subject)) return ['skipped','Its subject file is recorded but its bytes are not stored yet'];
      done=await write(step,{action:'source_note',source_id:subject,hash:files.get(item.subject_external_id!)!.sha256,text:item.verbatim.trim(),at_ms:item.at_ms,reported_by:item.reported_by.trim(),...(item.reported_at?{reported_at:item.reported_at}:{}),...(item.origin_ref?{origin_ref:item.origin_ref.trim()}:{}),external_id:item.external_id});
    } else {
      const item=plan.provider_observations.find(entry=>entry.external_id===step.external_id)!,receipt=ids.get(item.receipt_external_id!),output=item.output_external_id?ids.get(item.output_external_id):null;
      if(!receipt||(item.output_external_id&&!output)) return ['skipped','Its receipt or output file has not been recorded'];
      if(piped) {await settle(item.receipt_external_id,item.output_external_id);if(closed) return ['skipped',CLOSED];await recheck(receipt,output);}
      if([receipt,output].some(sourceId=>sourceId&&!available(sourceId))) return ['skipped','Its receipt or output file is recorded but its bytes are not stored yet'];
      done=await write(step,{action:'record_provider_observation',external_id:item.external_id,provider:item.provider,account_ref:item.account_ref.trim(),job_id:item.job_id,what:item.what.trim(),state:item.state,charge:item.charge,held:item.held,uncertainty:item.uncertainty?item.uncertainty.trim():null,observed_at:item.observed_at,receipt_id:receipt,output_source_id:output||null,...(item.node_id?{node_id:item.node_id}:{})});
    }
    return done.adopted?['unchanged','Saved meanwhile by another run of this plan']:['recorded',done.resent?RESENT:null];
  };
  // A save that landed just before the commercial was closed is a save, and is reported as one.
  const fault=(step:PlannedStep,error:unknown):Outcome=>{const message=error instanceof Error?error.message:String(error);return landed.has(step)?['recorded',(/^Saved\./.test(message)?message:'Saved. '+message)+(step.type==='source'?' Its bytes were not uploaded; run again after it reopens.':'')]:['failed',message];};
  for(const [index,step] of steps.entries()) {
    if(halted) break;
    // A failing step is reported and the run continues; a failing reporter stops the run.
    let outcome:Outcome|Held;
    try {outcome=await perform(step);} catch(error) {if(error===STOPPED) break;outcome=fault(step,error);}
    if(Array.isArray(outcome)) {await finish(index,step,outcome);continue;}
    // Piped: the record is saved and the lane moves on. The bytes take the next free upload, and the step is reported when they are stored.
    const ready=outcome;phase(step,'queued',ready.file.size_bytes);
    const task=(async()=>{
      await slot(ready.file.size_bytes);let result:Outcome;
      try {result=closed||halted?parked(step,ready):await store(step,ready);} catch(error) {result=fault(step,error);} finally {leave();release(ready.file.size_bytes);}
      await finish(index,step,result);
    })();
    uploading.set(step.external_id,task);pending.push(task);
  }
  await Promise.all(pending);
  if(halted) throw halted;
  // One read confirms every file this run stored. If it cannot be made the run is not thrown away: every item has already been answered by the Site
  // and reported, so the report is returned with the reason, and the files the Site answered as stored are counted from those answers.
  let unconfirmed:string|null=null;
  if(piped&&answered.size&&!closed) {
    const mine=++asked;
    try {learn(await io.load(),mine);stored.clear();heard.clear();} catch(error) {unconfirmed=error instanceof Error&&error.message?error.message:String(error);}
  }
  // A file the Site no longer reports as stored is said out loud and never left reported as uploaded.
  if(piped) {
    for(const [index,result] of slots.entries()) if(result&&result.type==='source'&&(result.outcome==='uploaded'||result.outcome==='recorded_and_uploaded')&&!available(ids.get(result.external_id))) await finish(index,steps[index],['failed','Stored bytes were not verified after upload']);
    if(halted) throw halted;
  }
  // When the commercial closed, or the closing read failed, the files the Site confirmed in its own replies are counted as stored.
  const view=stored.size?{...state,source_assets:[...state.source_assets.filter(asset=>!stored.has(asset.id)),...Array.from(stored,id=>({id,available:true}))]}:state;
  const summary=summarize(await buildSteps(plan,view)) as Record<StepType,Record<string,number>>;
  // A save that could not be read back is counted where it now is: a file waits for its bytes, anything else is present.
  for(const step of unread) {summary[step.type].new--;summary[step.type][step.type==='source'?'upload_needed':'present']++;}
  const results=slots.filter((result):result is StepResult=>!!result);
  // A dry run knows exactly what it would record, so that is what it counts against the limits: an item it would skip takes no room.
  const counted=options.commit?capacity:capacityOf(steps,loaded,options.maxTier??Infinity,new Set(results.filter(result=>result.outcome==='planned').map(result=>result.event_id)));
  return {project_id:plan.project_id,committed:options.commit,stage,revision_before:revisionBefore,revision_after:state.line.revision,writes,results,summary,capacity:counted,unconfirmed};
}

// The hand-off folder contract, shared by the tool that writes one and the page that reads one. A hand-off is one folder:
// the plan, an exact copy of each importable file named by its full SHA-256, and READY.json, which is written last.
// partial is the name a hand-off carries while the tool is still writing it; a folder under that name is never read.
export const HANDOFF={name:/^\d{8}T\d{6}Z-[a-f0-9]{8}$/,partial:/^\d{8}T\d{6}Z-[a-f0-9]{8}\.partial(?:-[A-Za-z0-9]{1,16})?$/,ready:'READY.json',plan:'IMPORT-PLAN.json',schema:1,maxReadyBytes:4096,maxPlanBytes:8*1024*1024,maxFileBytes:MAX_BYTES} as const;
export type HandoffReady={schema:1;project_id:string;handoff:string;plan_sha256:string;plan_bytes:number;plan_code:string;files:number;bytes:number;items:{files:number;human_receipts:number;feedback:number;provider_observations:number};built_at:string;claimed_by:string|null};
// What a session calls itself, as a hand-off carries it: one short line. A record with its working folder or its IDs in it is reduced to its title.
const sessionLabel=(value:unknown):string|null=>{
  const text=typeof value==='string'?value:value&&typeof value==='object'&&!Array.isArray(value)?(['title','label','name'] as const).map(key=>(value as Record<string,unknown>)[key]).find(item=>typeof item==='string'&&!!item.trim()):null;
  return typeof text==='string'&&text.trim()?text.trim().slice(0,200).trim():null;
};
// The plan as a hand-off carries it: keys sorted, one fixed layout, and the fields that exist to point at this computer taken out. Those are each file's
// path, the manifest paths, and everything about the session but its name. The SHA-256 of this text is the hand-off's identity.
export function canonicalPlanText(plan:ImportPlan):string {
  const {current_manifest_paths:_manifests,...rest}=plan;void _manifests;
  return JSON.stringify(canonical({...rest,...('current_claude_session' in plan?{current_claude_session:sessionLabel(plan.current_claude_session)}:{}),files:Array.isArray(plan.files)?plan.files.map(({path:_path,...file})=>{void _path;return file;}):plan.files}),null,1)+'\n';
}
// Every field of that plan that still carries a way back to this computer or to an account: a local path, an address, or something shaped like a
// credential. It is the rule stored text is held to, applied to every key and every text value, so "path-free" is checked and not assumed. A person's own
// quoted words are exempt here as they are everywhere else, and so is an ID in its own strict form, which has no room for a path or an address.
// Empty means the plan is free of them.
export function planLeaks(plan:ImportPlan):string[] {
  const found:string[]=[];
  const walk=(value:unknown,where:string)=>{
    if(typeof value==='string') {if(!/^(?:human_receipts|feedback)\[\d+\]\.verbatim$/.test(where)&&!(/external_ids?(?:\[\d+\])?$/.test(where)&&EXTERNAL.test(value))&&unsafeText(value,Infinity)) found.push(where);}
    else if(Array.isArray(value)) value.forEach((item,index)=>walk(item,where+'['+index+']'));
    else if(value&&typeof value==='object') for(const [name,item] of Object.entries(value)) {const at=where?where+'.'+name:name;if(unsafeText(name,Infinity)) found.push(at+' (the field name)');walk(item,at);}
  };
  walk(JSON.parse(canonicalPlanText(plan)),'');
  return found;
}
// Eight characters of the plan's SHA-256 in two groups, short enough for a person to compare with what the producing session printed.
export const planCode=(sha256:string)=>sha256.slice(0,4)+'-'+sha256.slice(4,8);
// READY.json is written by whoever made the folder, so each field is checked before any is believed. No problems means it is
// well formed for this folder and this commercial; whether it tells the truth is settled only by hashing the plan beside it.
export function readyProblems(value:unknown,folderName:string,projectId:string):string[] {
  if(!value||typeof value!=='object'||Array.isArray(value)) return ['READY.json is not a JSON object'];
  const ready=value as Partial<HandoffReady>,problems:string[]=[],whole=(n:unknown,max:number)=>Number.isSafeInteger(n)&&(n as number)>=0&&(n as number)<=max;
  if(ready.schema!==HANDOFF.schema) problems.push('READY.json is in a format this page does not know');
  if(ready.project_id!==projectId) problems.push('This hand-off was made for another commercial');
  if(!HANDOFF.name.test(folderName)||ready.handoff!==folderName) problems.push('READY.json names a different folder from the one it is in');
  if(typeof ready.plan_sha256!=='string'||!SHA.test(ready.plan_sha256)) problems.push('READY.json carries no SHA-256 for the plan');
  else if(folderName.slice(-8)!==ready.plan_sha256.slice(0,8)||ready.plan_code!==planCode(ready.plan_sha256)) problems.push('The folder name, the plan code and the plan SHA-256 in READY.json do not agree');
  if(!whole(ready.plan_bytes,HANDOFF.maxPlanBytes)||!ready.plan_bytes) problems.push('READY.json claims a plan size that cannot be right');
  if(!whole(ready.files,CAPACITY.source)||!whole(ready.bytes,(Number(ready.files)||0)*HANDOFF.maxFileBytes)) problems.push('READY.json claims more files or bytes than one hand-off can hold');
  const items=ready.items;if(!items||typeof items!=='object'||!(['files','human_receipts','feedback','provider_observations'] as const).every(key=>whole(items[key],100000))) problems.push('READY.json does not count the plan\'s items');
  if(!iso(ready.built_at)) problems.push('READY.json does not say when the hand-off was built');
  if(ready.claimed_by!==null&&(typeof ready.claimed_by!=='string'||ready.claimed_by.length>200||unsafeText(ready.claimed_by,200))) problems.push('READY.json names its session in a form that cannot be shown');
  return problems;
}
