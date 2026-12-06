// Pure transitions. Callers clone the aggregate and commit it under one revision
// CAS before dispatch. This module contains no provider transport or credentials.
export class OperationError extends Error {}
export type Unit = {code:string; scale:number; provider:string; account_ref:string};
export type Budget = {unit:Unit; ceiling:number; stage_limits:Record<string,number>; max_attempts:number; version:number; authorized_by:string; authorized_at:string};
export type ManifestBody = {project_id:string; stage_id:string; plan_version:number; inputs:Record<string,{version:string; sha256:string; approvals:string[]}>; policy_version:number; provider:string; account_ref:string; model:string; model_revision:string; prompt_version:string; settings:Record<string,string|number|boolean|null>};
export type Manifest = ManifestBody & {hash:string};
export type Diagnosis = {previous_job_id:string; evidence:string; failed_criterion:string; cause:string; correction:string};
export type Job = {id:string; operation_key:string; manifest:Manifest; unit_key:string; max_cost:number; remaining_reservation:number; diagnosis:Diagnosis|null; attempt:number; submission:'reserved'|'submitting'|'uncertain'|'accepted'|'not_accepted'; execution:'queued'|'running'|'succeeded'|'failed'; billing:'unsettled'|'settled'; provider_job_id:string|null; submitted_fence:number|null; observed_sequence:number; reconciliation_required:boolean; created_at:string};
export type Lease = {holder:string; fence:number; expires_at:number};
export type Ledger = {job_id:string; unit:Unit; component:string; kind:'charge'|'refund'; amount:number; receipt:string; actor:string; recorded_at:string};
export type Observation = {id:string; job_id:string; sequence:number; state:'running'|'succeeded'|'failed'; provider_job_id:string; observed_at:string};
export type Settlement = {job_id:string; receipt:string; source:string; actor:string; recorded_at:string; no_charge:boolean; covered_receipts:string[]};
export type AcceptanceEvidence = {job_id:string; receipt:string; source:string; actor:string; recorded_at:string; outcome:'accepted'|'not_accepted'|'cancelled_before_submission'; provider_job_id:string|null};
export type Operations = {schema_version:1; project_id:string; units:Record<string,Unit>; budgets:Record<string,Budget>; authorizations:Budget[]; jobs:Job[]; leases:Record<string,Lease>; fences:Record<string,number>; ledger:Ledger[]; observations:(Observation&{disposition:'applied'|'stale'|'conflict'|'terminal_preserved'})[]; settlements:Settlement[]; acceptance:AcceptanceEvidence[]; pending_financial:Ledger[]; reconciliations:{job_id:string; observations:string[]; state:'running'|'succeeded'|'failed'; source:string; actor:string; recorded_at:string}[]; outbox:{id:string; job_id:string; state:'pending'|'reconcile'|'acknowledged'}[]};
function check(condition:unknown,message:string):asserts condition {if(!condition) throw new OperationError(message);}
function ident(value:unknown,label='Identity'):asserts value is string {check(typeof value==='string'&&/^[a-zA-Z0-9._:-]{1,200}$/.test(value),label+' must be a stable bounded identity');}
function prose(value:unknown,label='Evidence'):asserts value is string {check(typeof value==='string'&&!!value.trim()&&value.length<=4000,label+' is required');}
function timestamp(value:unknown):asserts value is string {check(typeof value==='string'&&/^\d{4}-\d\d-\d\dT/.test(value)&&Number.isFinite(Date.parse(value)),'Use an explicit evidence timestamp');}
function integer(value:unknown,minimum=0):asserts value is number {check(typeof value==='number'&&Number.isSafeInteger(value)&&value>=minimum,'Use exact nonnegative integer amounts and counters');}
function exact(value:bigint) {check(value<=BigInt(Number.MAX_SAFE_INTEGER)&&value>=BigInt(Number.MIN_SAFE_INTEGER),'Exposure exceeds exact-integer capacity');return Number(value);}
const canonical=(value:unknown):unknown=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical((value as Record<string,unknown>)[key])])):value;
const same=(a:unknown,b:unknown)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
export function unitKey(unit:Unit) {check(!!unit&&typeof unit==='object','Explicit units are required');check(typeof unit.code==='string'&&/^[A-Z0-9_]{1,40}$/.test(unit.code),'Use an explicit denomination');integer(unit.scale);check(unit.scale<=6,'Unit scale exceeds six decimal places');ident(unit.provider,'Provider');ident(unit.account_ref,'Account');return JSON.stringify([unit.provider,unit.account_ref,unit.code]);}
export function createOperations(project_id:string):Operations {ident(project_id,'Project');return {schema_version:1,project_id,units:{},budgets:{},authorizations:[],jobs:[],leases:{},fences:{},ledger:[],observations:[],settlements:[],acceptance:[],pending_financial:[],reconciliations:[],outbox:[]};}
export function jobFor(state:Operations,id:string) {ident(id,'Job');const job=state.jobs.find(job=>job.id===id);check(job,'Job not found in this project');return job;}
export async function createManifest(body:ManifestBody):Promise<Manifest> {
  for(const key of ['project_id','stage_id','provider','account_ref','model','model_revision','prompt_version'] as const) ident(body[key],key);
  integer(body.plan_version,1);integer(body.policy_version,1);
  check(body.inputs&&typeof body.inputs==='object'&&!Array.isArray(body.inputs)&&Object.keys(body.inputs).length>0,'Exact approved inputs are required');
  for(const [id,input] of Object.entries(body.inputs)) {ident(id,'Input step');check(!!input&&typeof input==='object','Input identity is missing');ident(input.version,'Input version');check(/^[a-f0-9]{64}$/.test(input.sha256),'Input checksum is missing');check(Array.isArray(input.approvals)&&input.approvals.length>0,'Input approval receipts are missing');input.approvals.forEach(id=>ident(id,'Approval'));}
  check(body.settings&&typeof body.settings==='object'&&!Array.isArray(body.settings)&&Object.keys(body.settings).length<=40,'Use bounded explicit generation settings');
  for(const [key,value] of Object.entries(body.settings)) {ident(key,'Setting');check(value===null||typeof value==='boolean'||typeof value==='string'&&value.length<=1000||typeof value==='number'&&Number.isFinite(value),'Unsupported generation setting');}
  // Construct a fresh object so unrecognized caller fields cannot change hashing.
  const clean:ManifestBody={project_id:body.project_id,stage_id:body.stage_id,plan_version:body.plan_version,inputs:structuredClone(body.inputs),policy_version:body.policy_version,provider:body.provider,account_ref:body.account_ref,model:body.model,model_revision:body.model_revision,prompt_version:body.prompt_version,settings:structuredClone(body.settings)};
  const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(canonical(clean))));
  return {...clean,hash:Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('')};
}
export function balance(state:Operations,key:string,stage?:string) {
  const budget=state.budgets[key];check(budget,'Authorize an allowance in this unit/account first');
  const jobs=state.jobs.filter(job=>job.unit_key===key&&(!stage||job.manifest.stage_id===stage)),ids=new Set(jobs.map(job=>job.id));
  const net=state.ledger.filter(row=>ids.has(row.job_id)).reduce((sum,row)=>sum+(row.kind==='charge'?BigInt(row.amount):-BigInt(row.amount)),BigInt(0));
  const reserved=jobs.reduce((sum,job)=>sum+BigInt(job.remaining_reservation),BigInt(0)),ceiling=stage?(budget.stage_limits[stage]??0):budget.ceiling;
  return {ceiling,net_charged:exact(net),reserved:exact(reserved),exposure:exact(net+reserved),available:exact(BigInt(ceiling)-net-reserved)};
}
export function authorizeBudget(state:Operations,input:Omit<Budget,'version'>) {
  const key=unitKey(input.unit);integer(input.ceiling);ident(input.authorized_by,'Actor');timestamp(input.authorized_at);
  check(!state.units[key]||same(state.units[key],input.unit),'A denomination/account scale cannot be redefined');
  check(input.stage_limits&&typeof input.stage_limits==='object'&&!Array.isArray(input.stage_limits),'Explicit stage allowances are required');
  for(const [stage,limit] of Object.entries(input.stage_limits)) {ident(stage,'Stage');integer(limit);check(limit<=input.ceiling,'Stage ceiling exceeds project ceiling');}
  integer(input.max_attempts,1);check(input.max_attempts<=10,'Use a bounded attempt cap of at most ten');
  if(state.budgets[key]) {check(input.ceiling>=balance(state,key).exposure,'An allowance cannot erase existing liability');for(const stage of new Set(state.jobs.filter(job=>job.unit_key===key).map(job=>job.manifest.stage_id))) check((input.stage_limits[stage]??0)>=balance(state,key,stage).exposure,'A stage allowance cannot erase existing liability');}
  const budget=structuredClone({...input,version:exact(BigInt(state.budgets[key]?.version??0)+BigInt(1))});state.units[key]=structuredClone(input.unit);state.budgets[key]=budget;state.authorizations.push(structuredClone(budget));return budget;
}
export async function reserveJob(state:Operations,input:{id:string; operation_key:string; manifest:Manifest; unit:Unit; max_cost:number; diagnosis:Diagnosis|null; created_at:string},prerequisitesApproved:boolean) {
  ident(input.id,'Job');ident(input.operation_key,'Operation');timestamp(input.created_at);integer(input.max_cost,1);
  const normalized=await createManifest(input.manifest);check(normalized.hash===input.manifest.hash,'Manifest hash does not match its immutable content');check(input.manifest.project_id===state.project_id,'Manifest belongs to another project');
  const key=unitKey(input.unit),old=state.jobs.find(job=>job.operation_key===input.operation_key);
  if(old) {check(same(old.manifest,normalized)&&same(state.units[old.unit_key],input.unit)&&old.max_cost===input.max_cost&&same(old.diagnosis,input.diagnosis),'An operation key cannot be reused with changed inputs');return {job:old,duplicate:true};}
  check(!state.jobs.some(job=>job.id===input.id),'Job identity is already in use');check(prerequisitesApproved===true,'Exact prerequisites must be approved before reservation');
  const budget=state.budgets[key];check(budget&&same(budget.unit,input.unit),'No allowance exists in this exact unit/account');check(input.manifest.account_ref===input.unit.account_ref&&input.manifest.provider===input.unit.provider,'Manifest and allowance provider/accounts differ');check(input.manifest.policy_version===budget.version,'Budget policy changed; rebuild the manifest');
  const prior=state.jobs.filter(job=>job.manifest.stage_id===input.manifest.stage_id);
  check(!prior.some(job=>job.billing==='unsettled'||job.reconciliation_required||['submitting','uncertain'].includes(job.submission)||job.submission!=='not_accepted'&&['queued','running'].includes(job.execution)),'Reconcile the existing job and its charge before creating a retake');
  check(prior.length<budget.max_attempts,'Retake cap reached');
  if(prior.length) {check(input.diagnosis&&input.diagnosis.previous_job_id===prior.at(-1)!.id,'Retake diagnosis must identify the preceding job');for(const key of ['evidence','failed_criterion','cause','correction'] as const) prose(input.diagnosis[key],'Retake '+key);}
  else check(input.diagnosis===null,'The first attempt cannot name a prior diagnosis');
  check(balance(state,key).available>=input.max_cost,'Project allowance is insufficient');check(balance(state,key,input.manifest.stage_id).available>=input.max_cost,'Stage allowance is insufficient');
  const job:Job={id:input.id,operation_key:input.operation_key,manifest:normalized,unit_key:key,max_cost:input.max_cost,remaining_reservation:input.max_cost,diagnosis:structuredClone(input.diagnosis),attempt:prior.length+1,submission:'reserved',execution:'queued',billing:'unsettled',provider_job_id:null,submitted_fence:null,observed_sequence:-1,reconciliation_required:false,created_at:input.created_at};
  state.jobs.push(job);state.outbox.push({id:'dispatch:'+job.id,job_id:job.id,state:'pending'});return {job,duplicate:false};
}
export function acquireLease(state:Operations,stage:string,holder:string,now:number,ttl:number) {
  ident(stage,'Stage');ident(holder,'Holder');integer(now);integer(ttl,1);check(ttl<=300000,'Use a bounded lease of at most five minutes');const old=state.leases[stage];
  check(!old||old.expires_at<=now||old.holder===holder,'Another producer owns this task lease');
  const fence=old&&old.holder===holder&&old.expires_at>now?old.fence:exact(BigInt(state.fences[stage]??0)+BigInt(1));state.fences[stage]=fence;
  return state.leases[stage]={holder,fence,expires_at:exact(BigInt(now)+BigInt(ttl))};
}
export function beginSubmission(state:Operations,id:string,holder:string,fence:number,now:number,currentManifestHash:string,prerequisitesApproved:boolean) {
  integer(now);integer(fence,1);const job=jobFor(state,id),lease=state.leases[job.manifest.stage_id];
  check(lease&&lease.holder===holder&&lease.fence===fence&&lease.expires_at>now,'Lease is expired or fenced out');check(job.manifest.hash===currentManifestHash&&prerequisitesApproved===true,'Inputs or their approvals changed before submission');
  check(state.budgets[job.unit_key]?.version===job.manifest.policy_version,'Budget policy changed before submission');
  if(job.submission!=='reserved') return {job,dispatch:false,reconcile:['submitting','uncertain'].includes(job.submission)};
  job.submission='submitting';job.submitted_fence=fence;state.outbox.find(event=>event.job_id===id)!.state='reconcile';return {job,dispatch:true,reconcile:false};
}
export function markUncertain(state:Operations,id:string) {const job=jobFor(state,id);check(['submitting','uncertain'].includes(job.submission),'Only a submitted request can become uncertain');job.submission='uncertain';return job;}
export function recordAcceptance(state:Operations,input:AcceptanceEvidence) {
  const job=jobFor(state,input.job_id);ident(input.receipt,'Receipt');prose(input.source,'Evidence source');ident(input.actor,'Actor');timestamp(input.recorded_at);
  check(['accepted','not_accepted','cancelled_before_submission'].includes(input.outcome),'Unknown acceptance outcome');
  const business=(row:AcceptanceEvidence)=>({job_id:row.job_id,receipt:row.receipt,source:row.source,outcome:row.outcome,provider_job_id:row.provider_job_id});
  const old=state.acceptance.find(row=>row.job_id===job.id&&row.receipt===input.receipt);if(old) {check(same(business(old),business(input)),'Acceptance receipt conflicts');return job;}
  if(input.outcome==='accepted') {
    ident(input.provider_job_id,'Provider job');check(['submitting','uncertain','accepted'].includes(job.submission),'No submitted request exists');check(!job.provider_job_id||job.provider_job_id===input.provider_job_id,'Provider identity conflicts');
    check(!state.jobs.some(other=>other.id!==job.id&&other.manifest.provider===job.manifest.provider&&other.manifest.account_ref===job.manifest.account_ref&&other.provider_job_id===input.provider_job_id),'Provider job already belongs to another operation');
    job.provider_job_id=input.provider_job_id;job.submission='accepted';
  } else {
    check(input.provider_job_id===null,'No-acceptance evidence cannot name an accepted provider job');
    check(input.outcome==='cancelled_before_submission'?job.submission==='reserved':['submitting','uncertain','not_accepted'].includes(job.submission),'Definitive no-acceptance evidence is required; an accepted job cannot be cancelled here');
    job.submission='not_accepted';job.execution='failed';
  }
  state.acceptance.push(structuredClone(input));state.outbox.find(event=>event.job_id===job.id)!.state='acknowledged';return job;
}
export function observe(state:Operations,input:Observation) {
  const job=jobFor(state,input.job_id);ident(input.id,'Observation');integer(input.sequence);timestamp(input.observed_at);check(['running','succeeded','failed'].includes(input.state),'Unknown execution state');
  check(job.submission==='accepted'&&job.provider_job_id===input.provider_job_id,'Observation must name the reconciled provider job');
  const old=state.observations.find(row=>row.id===input.id);if(old) {const evidence={id:old.id,job_id:old.job_id,sequence:old.sequence,state:old.state,provider_job_id:old.provider_job_id,observed_at:old.observed_at};check(same(evidence,input),'Observation ID reused with different evidence');return old.disposition;}
  const sameSequence=state.observations.find(row=>row.job_id===job.id&&row.sequence===input.sequence);
  let disposition:'applied'|'stale'|'conflict'|'terminal_preserved'='applied';
  if(sameSequence&&sameSequence.state!==input.state) {disposition='conflict';job.reconciliation_required=true;}
  else if(input.sequence<=job.observed_sequence) disposition='stale';
  else if(['succeeded','failed'].includes(job.execution)&&job.execution!==input.state) {disposition='terminal_preserved';if(input.state!=='running') job.reconciliation_required=true;}
  else {job.observed_sequence=input.sequence;job.execution=input.state;}
  state.observations.push({...structuredClone(input),disposition});return disposition;
}
export function resolveObservations(state:Operations,input:Operations['reconciliations'][number]) {
  const job=jobFor(state,input.job_id);prose(input.source,'Authoritative reconciliation source');ident(input.actor,'Actor');timestamp(input.recorded_at);check(['running','succeeded','failed'].includes(input.state),'Unknown authoritative execution state');
  check(Array.isArray(input.observations)&&input.observations.length>0,'Identify the conflicting observations');
  const already=new Set(state.reconciliations.filter(row=>row.job_id===job.id).flatMap(row=>row.observations));
  const conflicts=state.observations.filter(row=>row.job_id===job.id&&!already.has(row.id)&&(row.disposition==='conflict'||row.disposition==='terminal_preserved'&&row.state!=='running')).map(row=>row.id).sort();
  check(job.reconciliation_required&&same([...new Set(input.observations)].sort(),conflicts),'Reconcile every outstanding conflicting observation');
  state.reconciliations.push(structuredClone(input));job.execution=input.state;job.reconciliation_required=false;job.observed_sequence=Math.max(job.observed_sequence,...state.observations.filter(row=>row.job_id===job.id).map(row=>row.sequence));return job;
}
export function postLedger(state:Operations,input:Ledger) {
  const job=jobFor(state,input.job_id);integer(input.amount,1);ident(input.receipt,'Receipt');ident(input.component,'Receipt component');ident(input.actor,'Actor');timestamp(input.recorded_at);check(input.kind==='charge'||input.kind==='refund','Unknown financial entry type');
  check(unitKey(input.unit)===job.unit_key&&same(input.unit,state.units[job.unit_key]),'Financial evidence unit/provider/account does not match the job');
  const business=(row:Ledger)=>({job_id:row.job_id,unit:row.unit,component:row.component,receipt:row.receipt,kind:row.kind,amount:row.amount});
  const old=[...state.ledger,...state.pending_financial].find(row=>row.receipt===input.receipt&&row.component===input.component&&row.unit.provider===input.unit.provider&&row.unit.account_ref===input.unit.account_ref);
  if(old) {check(same(business(old),business(input)),'Financial receipt conflicts');return false;}
  const netFor=(id:string)=>state.ledger.filter(row=>row.job_id===id).reduce((n,row)=>n+(row.kind==='charge'?BigInt(row.amount):-BigInt(row.amount)),BigInt(0));
  if(input.kind==='refund'&&BigInt(input.amount)>netFor(job.id)) {state.pending_financial.push(structuredClone(input));job.billing='unsettled';return false;}
  // Unexpected charges remain liabilities, even over budget or after settlement.
  state.ledger.push(structuredClone(input));
  if(input.kind==='charge') {job.remaining_reservation=Math.max(0,job.remaining_reservation-input.amount);job.billing='unsettled';}
  for(const pending of [...state.pending_financial])if(pending.job_id===job.id&&BigInt(pending.amount)<=netFor(job.id)) {state.ledger.push(pending);state.pending_financial=state.pending_financial.filter(row=>row!==pending);}
  return true;
}
export function settle(state:Operations,input:Settlement) {
  const job=jobFor(state,input.job_id);ident(input.receipt,'Settlement receipt');prose(input.source,'Definitive billing source');ident(input.actor,'Actor');timestamp(input.recorded_at);check(typeof input.no_charge==='boolean'&&Array.isArray(input.covered_receipts),'Explicit billing evidence is required');input.covered_receipts.forEach(id=>ident(id,'Covered charge'));
  const business=(row:Settlement)=>({job_id:row.job_id,receipt:row.receipt,source:row.source,no_charge:row.no_charge,covered_receipts:row.covered_receipts});
  const old=state.settlements.find(row=>row.job_id===job.id&&row.receipt===input.receipt);if(old) {check(same(business(old),business(input)),'Settlement receipt conflicts');return job;}
  check(!job.reconciliation_required,'Conflicting provider evidence still needs reconciliation');check(!state.pending_financial.some(row=>row.job_id===job.id),'Unapplied financial evidence still needs reconciliation');check(['succeeded','failed'].includes(job.execution)||job.submission==='not_accepted','Execution or acceptance is still unresolved');
  const charges=state.ledger.filter(row=>row.job_id===job.id&&row.kind==='charge').map(row=>row.receipt).sort();
  check(same([...new Set(input.covered_receipts)].sort(),charges),'Settlement must cover every recorded charge receipt');check(input.no_charge?charges.length===0:charges.length>0,'No-charge evidence contradicts the charge history');
  state.settlements.push(structuredClone(input));job.billing='settled';job.remaining_reservation=0;return job;
}
