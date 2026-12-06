import {z} from 'zod';
import {database} from '../../lib/db';
import {RuleError,nodeFor,statusFor,versionFor,setAside,type Availability,type Line} from '../../lib/production-line/model';
import {readLine,type ReviewMode,type LineData} from './store';
import {createOperations,authorizeBudget,createManifest,reserveJob,acquireLease,beginSubmission,recordAcceptance,observe,resolveObservations,postLedger,settle,jobFor,unitKey,OperationError,type Manifest,type Job,type Unit} from './operations';

// This adapter has no network transport. The fixed denomination cannot be
// mistaken for dollars or provider credits and never creates spend authority.
export const TEST_UNIT:Unit={code:'TEST_CREDITS',scale:2,provider:'synthetic',account_ref:'validation'};
const id=z.string().regex(/^[a-zA-Z0-9._:-]{1,160}$/),amount=z.number().int().min(0).max(100000000),text=z.string().trim().min(1).max(2000);
const diagnosis=z.object({previous_job_id:id,evidence:text,failed_criterion:text,cause:text,correction:text}).strict().nullable();
const actions=z.discriminatedUnion('action',[
  z.object({action:z.literal('simulate_budget'),ceiling:amount,stage_limits:z.record(id,amount),max_attempts:z.number().int().min(1).max(10)}),
  z.object({action:z.literal('simulate_reserve'),node_id:id,operation_key:id,max_cost:amount.min(1),diagnosis}),
  z.object({action:z.literal('simulate_lease'),node_id:id,ttl_ms:z.number().int().min(1).max(300000).default(60000)}),
  z.object({action:z.literal('simulate_submit'),job_id:id,fence:z.number().int().positive(),outcome:z.enum(['accepted','not_accepted']).default('accepted'),lose_response:z.boolean().default(false),interrupt_before_provider:z.boolean().default(false),retry_dispatch:z.boolean().default(false),pause_after_intent_ms:z.number().int().min(0).max(2000).default(0),pause_before_acceptance_ms:z.number().int().min(0).max(2000).default(0)}),
  z.object({action:z.literal('simulate_reconcile'),job_id:id}),
  z.object({action:z.literal('simulate_cancel'),job_id:id}),
  z.object({action:z.literal('simulate_fence_unaccepted'),job_id:id}),
  z.object({action:z.literal('simulate_observe'),job_id:id,observation_id:id,sequence:z.number().int().nonnegative(),state:z.enum(['running','succeeded','failed'])}),
  z.object({action:z.literal('simulate_resolve_observations'),job_id:id,observations:z.array(id).min(1).max(100),state:z.enum(['running','succeeded','failed']),source:text}),
  z.object({action:z.literal('simulate_charge'),job_id:id,receipt:id,amount:amount.min(1),kind:z.enum(['charge','refund'])}),
  z.object({action:z.literal('simulate_settle'),job_id:id,receipt:id,no_charge:z.boolean(),covered_receipts:z.array(id).max(100)}),
]);
type ProviderRow={job_id:string;project_id:string;manifest_hash:string;provider_job_id:string;outcome:'accepted'|'not_accepted';created_at:string};
async function providerReceipt(projectId:string,jobId:string) {return database().prepare('SELECT * FROM production_line_simulated_provider WHERE project_id=? AND job_id=?').bind(projectId,jobId).first<ProviderRow>();}
async function providerSubmit(line:Line,job:Job,outcome:'accepted'|'not_accepted',leaseDeadline=Date.now()+30000) {
  // This happens AFTER the aggregate/outbox CAS. Never call before that commit.
  await database().prepare("INSERT INTO production_line_simulated_provider (job_id,project_id,manifest_hash,provider_job_id,outcome,created_at) SELECT ?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM production_line_validation WHERE project_id=? AND revision=?) AND CAST((julianday('now')-2440587.5)*86400000 AS INTEGER) < ? ON CONFLICT(job_id) DO NOTHING").bind(job.id,line.project_id,job.manifest.hash,'mock-'+job.id,outcome,new Date().toISOString(),line.project_id,line.revision,leaseDeadline).run();
  const receipt=await providerReceipt(line.project_id,job.id);
  if(!receipt)throw new RuleError(409,'Dispatch revision or lease changed before provider acceptance. Keep this job and reconcile it.');
  if(receipt.manifest_hash!==job.manifest.hash||receipt.outcome!==outcome) throw new RuleError(409,'Simulated provider receipt conflicts; reconcile before continuing');
  return receipt;
}
async function manifestFor(line:Line,stageId:string,available:Availability):Promise<Manifest> {
  const stage=nodeFor(line,stageId);if(stage.role!=='clip') throw new RuleError(422,'The simulation covers native clip jobs only');
  const ops=line.operations,budget=ops?.budgets[unitKey(TEST_UNIT)];if(!budget) throw new RuleError(422,'Save a test allowance first');
  const inputs:Manifest['inputs']={},visited=new Set<string>();
  const include=(nodeId:string)=>{
    if(visited.has(nodeId))return;visited.add(nodeId);const node=nodeFor(line,nodeId);
    if(statusFor(line,nodeId,available).state!=='approved') throw new RuleError(422,'Approve the exact synthetic prerequisite: '+node.title);
    const version=versionFor(line,line.current[nodeId]);
    const latest=new Map<string,string>();for(const decision of line.decisions.filter(d=>d.version_id===version.id&&d.hash===version.hash&&d.decision==='approved'&&!setAside(d)))for(const scope of decision.scopes)latest.set(scope,decision.id);
    inputs[nodeId]={version:version.id,sha256:version.hash,approvals:[...new Set(node.scopes.map(scope=>latest.get(scope)!))].sort()};node.depends_on.forEach(include);
  };
  stage.depends_on.forEach(include);
  return createManifest({project_id:line.project_id,stage_id:stageId,plan_version:line.plan_version,inputs,policy_version:budget.version,provider:TEST_UNIT.provider,account_ref:TEST_UNIT.account_ref,model:'deterministic-test-provider',model_revision:'v1',prompt_version:'simulation-v1',settings:{synthetic:true}});
}
export async function prepareSimulation(raw:Record<string,unknown>,data:Pick<LineData,'line'|'assets'>,mode:ReviewMode,actor:string,now:string):Promise<{details:unknown;result:Record<string,unknown>;afterCommit?:()=>Promise<void>}> {
  if(mode!=='validation') throw new RuleError(403,'Job simulation is isolated from the commercial pilot');
  const parsed=actions.safeParse(raw);if(!parsed.success) throw new RuleError(400,parsed.error.issues.map(issue=>issue.path.join('.')+': '+issue.message).join('; '));
  const action=parsed.data,line=data.line;line.operations??=createOperations(line.project_id);const ops=line.operations;
  if(action.action==='simulate_reserve'&&(ops.jobs.length>=180||ops.ledger.length>=1000||ops.observations.length>=2000)) throw new RuleError(422,'Simulation history is full; export it before extending test capacity');
  const available=Object.fromEntries(data.assets.map(asset=>[asset.id,asset.available]));
  try {
    if(action.action==='simulate_budget') {
      for(const stage of Object.keys(action.stage_limits)) {const historical=ops.jobs.some(job=>job.manifest.stage_id===stage)&&Object.hasOwn(ops.budgets[unitKey(TEST_UNIT)]?.stage_limits||{},stage);if(!historical&&nodeFor(line,stage).role!=='clip')throw new RuleError(422,'Allow only current clip stages or existing historical liabilities');}
      const budget=authorizeBudget(ops,{unit:TEST_UNIT,ceiling:action.ceiling,stage_limits:action.stage_limits,max_attempts:action.max_attempts,authorized_by:actor,authorized_at:now});return {details:{simulation:true,budget},result:{budget_version:budget.version}};
    }
    if(action.action==='simulate_reserve') {
      const manifest=await manifestFor(line,action.node_id,available),result=await reserveJob(ops,{id:crypto.randomUUID(),operation_key:action.operation_key,unit:TEST_UNIT,manifest,max_cost:action.max_cost,diagnosis:action.diagnosis,created_at:now},true);
      return {details:{simulation:true,job:result.job},result:{job_id:result.job.id,manifest_hash:manifest.hash,operation_duplicate:result.duplicate}};
    }
    if(action.action==='simulate_lease') {nodeFor(line,action.node_id);const lease=acquireLease(ops,action.node_id,actor,Date.parse(now),action.ttl_ms);return {details:{simulation:true,lease},result:{lease}};}
    const job=jobFor(ops,action.job_id);
    if(action.action==='simulate_submit') {
      const manifest=await manifestFor(line,job.manifest.stage_id,available),intent=beginSubmission(ops,job.id,actor,action.fence,Date.parse(now),manifest.hash,true);
      return {details:{simulation:true,job_id:job.id,outcome:action.outcome},result:{job_id:job.id,dispatch:intent.dispatch,reconcile:intent.reconcile},...((intent.dispatch||action.retry_dispatch&&['submitting','uncertain'].includes(job.submission))?{afterCommit:async()=>{if(action.pause_after_intent_ms)await new Promise(resolve=>setTimeout(resolve,action.pause_after_intent_ms));if(action.interrupt_before_provider)throw new RuleError(504,'TEST: dispatch intent is saved; provider was not contacted. Reconcile or retry this same job.');const fresh=await readLine(line.project_id,'validation'),freshOps=fresh.line.operations;if(!freshOps)throw new RuleError(409,'Saved dispatch intent is missing');const freshJob=jobFor(freshOps,job.id),freshAvailable=Object.fromEntries(fresh.assets.map(asset=>[asset.id,asset.available]));const latestManifest=await manifestFor(fresh.line,job.manifest.stage_id,freshAvailable);try{beginSubmission(freshOps,job.id,actor,action.fence,Date.now(),latestManifest.hash,true);}catch(error){throw new RuleError(409,error instanceof Error?error.message:'Dispatch fence changed');}if(!['submitting','uncertain'].includes(freshJob.submission))throw new RuleError(409,'This job is no longer awaiting dispatch; reconcile its saved receipt');if(action.pause_before_acceptance_ms)await new Promise(resolve=>setTimeout(resolve,action.pause_before_acceptance_ms));await providerSubmit(fresh.line,freshJob,action.outcome,freshOps.leases[job.manifest.stage_id].expires_at);if(action.lose_response)throw new RuleError(504,'TEST: provider receipt is durable, but its response was lost. Reconcile this same job; do not create a replacement.');}}:{})};
    }
    if(action.action==='simulate_fence_unaccepted') {if(!['submitting','uncertain'].includes(job.submission))throw new RuleError(422,'Only an unresolved submission can use the simulated provider fence');return {details:{simulation:true,job_id:job.id},result:{reconcile:true},afterCommit:async()=>{await providerSubmit(line,job,'not_accepted');}};}
    if(action.action==='simulate_reconcile') {
      const receipt=await providerReceipt(line.project_id,job.id);if(!receipt)throw new RuleError(409,'No definitive provider receipt yet. Keep the reservation and reconcile the same job.');if(receipt.manifest_hash!==job.manifest.hash)throw new RuleError(409,'Provider manifest mismatch');
      recordAcceptance(ops,{job_id:job.id,receipt:'mock-acceptance-'+job.id,source:'Separate durable simulated-provider receipt; no external provider',actor,recorded_at:now,outcome:receipt.outcome,provider_job_id:receipt.outcome==='accepted'?receipt.provider_job_id:null});
      return {details:{simulation:true,receipt},result:{job_id:job.id,submission:job.submission,provider_receipt_count:1}};
    }
    if(action.action==='simulate_cancel') {recordAcceptance(ops,{job_id:job.id,receipt:'mock-cancel-'+job.id,source:'Cancelled before submission intent',actor,recorded_at:now,outcome:'cancelled_before_submission',provider_job_id:null});return {details:{simulation:true,job_id:job.id},result:{job_id:job.id}};}
    if(action.action==='simulate_observe') {const disposition=observe(ops,{job_id:job.id,id:action.observation_id,sequence:action.sequence,state:action.state,provider_job_id:job.provider_job_id||'',observed_at:now});return {details:{simulation:true,job_id:job.id,disposition},result:{disposition}};}
    if(action.action==='simulate_resolve_observations') {resolveObservations(ops,{job_id:job.id,observations:action.observations,state:action.state,source:'SIMULATION: '+action.source,actor,recorded_at:now});return {details:{simulation:true,job_id:job.id},result:{reconciled:true}};}
    if(action.action==='simulate_charge') {const changed=postLedger(ops,{job_id:job.id,unit:TEST_UNIT,component:'main',kind:action.kind,amount:action.amount,receipt:action.receipt,actor,recorded_at:now});return {details:{simulation:true,job_id:job.id,receipt:action.receipt},result:{changed}};}
    settle(ops,{job_id:job.id,receipt:action.receipt,source:'Explicit deterministic-provider billing finality; no external charge',actor,recorded_at:now,no_charge:action.no_charge,covered_receipts:action.covered_receipts});
    return {details:{simulation:true,job_id:job.id,receipt:action.receipt},result:{billing:job.billing}};
  } catch(error) {if(error instanceof OperationError)throw new RuleError(422,error.message);throw error;}
}
