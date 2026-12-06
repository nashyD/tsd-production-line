import {z} from 'zod';
import {RuleError,dependencies,nodeFor,sameInputs,statusFor,activeSkip,oneAnimatic,type Line,type Availability} from './model';
import {holdOn,standingOf,TAKE_BACK_MS} from './gate';

// A batch is spending authority for these exact words and provider requests, never a creative decision.
// It lives in the existing CAS-protected line aggregate. No old record needs migration.
const id=z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/);
const sha=z.string().regex(/^[a-f0-9]{64}$/);
const words=z.string().min(1).max(4000).refine(v=>v.trim().length>0,'Words cannot be blank');
const at=z.string().datetime({offset:true});
const minor=z.number().int().min(0).max(1e12);
export const moneySchema=z.object({amount_minor:minor,scale:z.number().int().min(0).max(6),unit:z.string().regex(/^[A-Z][A-Z0-9_]{1,19}$/)}).strict();
export const voicePlanSchema=z.object({
 batch_id:id,project_id:z.string().regex(/^[a-z0-9][a-z0-9-]{0,99}$/),
 purpose:words,plan_version:z.number().int().positive(),
 input_versions:z.record(z.string().nullable()),base_voice_version:z.string().nullable(),
 budget:moneySchema,
 jobs:z.array(z.object({job_id:id,speaker:z.string().trim().min(1).max(120),text:words,
  provider:z.string().regex(/^[a-z0-9][a-z0-9._-]{1,59}$/),account_ref:z.string().trim().min(1).max(160),
  voice_id:z.string().trim().min(1).max(160),model:z.string().trim().min(1).max(120),
  request_sha256:sha,quote_minor:minor,quote_reference:z.string().trim().min(1).max(240)
 }).strict()).min(1).max(40)
}).strict();
export type VoicePlan=z.infer<typeof voicePlanSchema>;
const allocationSchema=z.object({project_id:z.string(),batch_id:id,plan_sha256:sha,cap_minor:minor}).strict();
export const voiceAuthorizationSchema=z.object({reference:id,his_words:words,said_at:at,
 cap:moneySchema,allocations:z.array(allocationSchema).min(1).max(20),firsthand:z.literal(true)
}).strict();
export type VoiceAuthorization=z.infer<typeof voiceAuthorizationSchema>&{recorded_by:string;recorded_at:string;sha256:string;relayed?:{session:string;by:string}};
export const voiceReceiptSchema=z.object({attempt_id:id,outcome:z.enum(['succeeded','failed','not_submitted']),
 provider_job_id:z.string().trim().min(1).max(160).nullable(),receipt_sha256:sha,charge_minor:minor,
 output_sha256:sha.nullable(),completed_at:at,explanation:words
}).strict();
export type VoiceReceipt=z.infer<typeof voiceReceiptSchema>;
export type VoiceAttempt={id:string;job_id:string;request_sha256:string;reserved_minor:number;created_at:string;expires_at:string;
 state:'uncertain'|'succeeded'|'failed'|'not_submitted';receipt?:VoiceReceipt};
export type VoiceBatch={plan:VoicePlan;plan_sha256:string;proposed_by:string;proposed_at:string;
 authorization?:VoiceAuthorization;attempts:VoiceAttempt[];
 retries:{job_id:string;after_attempt_id:string;his_words:string;said_at:string;recorded_by:string;recorded_at:string;used_by?:string}[];
 combined?:{sha256:string;manifest:{job_id:string;attempt_id:string;output_sha256:string}[];version_id?:string};
};
export const VOICE_BATCH_LIMITS={batches:20,attempts:120,bytes:350000,request_bytes:65536,permit_ms:60000} as const;
function fail(message:string):never {throw new RuleError(422,message);}
export function parseVoice<T>(schema:z.ZodType<T>,value:unknown):T {const p=schema.safeParse(value);if(!p.success)throw new RuleError(400,p.error.issues.map(i=>i.path.join('.')+': '+i.message).join('; '));return p.data;}
export function voiceBatch(line:Line,batchId:string):VoiceBatch {return line.voice_batches?.find(b=>b.plan.batch_id===batchId)||fail('Voice batch not found in this project');}
export const voiceComplete=(batch:VoiceBatch)=>batch.plan.jobs.every(j=>batch.attempts.some(a=>a.job_id===j.job_id&&a.state==='succeeded'));
export const voiceCommitted=(batch:VoiceBatch)=>batch.attempts.reduce((sum,a)=>sum+(a.receipt?a.receipt.charge_minor:a.reserved_minor),0);
export function voiceCapacity(line:Line){if(new TextEncoder().encode(JSON.stringify(line.voice_batches||[])).byteLength>VOICE_BATCH_LIMITS.bytes)fail('Voice batch ledger is full; export its history before extending storage');}
export function voiceContext(line:Line,plan:VoicePlan,available:Availability){
 if(plan.project_id!==line.project_id||!line.speech_required)fail('Voice plan is for another project or this project has no Voice step');
 // On one Animatic the voice is reviewed inside the Animatic, so there is no Voice step for a batch to offer to.
 if(oneAnimatic(line))fail('This commercial reviews its voice inside its Animatic, so a Voice batch has no step to go to. Put the voice in the next animatic and offer that.');
 if(plan.plan_version!==line.plan_version||!sameInputs(plan.input_versions,dependencies(line,nodeFor(line,'voice')))||(line.current.voice||null)!==plan.base_voice_version)fail('Voice or its source inputs changed; propose a new exact batch for the current versions');
 if(statusFor(line,'final',available).state==='approved')fail('The full cut is approved; the owner must send it back before revising Voice');
 if(activeSkip(line,'voice'))fail('Withdraw the Voice skip before generating or offering a batch');
 if(holdOn(line,'voice'))fail('The owner has put Voice on hold');
 if(!['approved','skipped'].includes(statusFor(line,'script',available).state))fail('Script must be approved or explicitly marked as not reviewed here');
}
export function proposeVoice(line:Line,raw:unknown,planHash:string,actor:string,now:string,available:Availability){
 const plan=parseVoice(voicePlanSchema,raw);voiceContext(line,plan,available);
 const old=line.voice_batches?.find(b=>b.plan.batch_id===plan.batch_id);
 if(old){if(old.plan_sha256!==planHash)fail('This batch ID already names a different immutable plan');return old;}
 if((line.voice_batches?.length||0)>=VOICE_BATCH_LIMITS.batches)fail('This project has reached its Voice batch history limit');
 if(new Set(plan.jobs.map(j=>j.job_id)).size!==plan.jobs.length)fail('Each planned job needs a unique ID');
 if(plan.jobs.reduce((n,j)=>n+j.quote_minor,0)>plan.budget.amount_minor)fail('The planned jobs exceed the batch cap');
 const batch:VoiceBatch={plan,plan_sha256:planHash,proposed_by:actor,proposed_at:now,attempts:[],retries:[]};
 (line.voice_batches??=[]).push(batch);voiceCapacity(line);return batch;
}
export function authorizeVoice(line:Line,batch:VoiceBatch,raw:unknown,authorizationHash:string,actor:string,now:string,available:Availability){
 voiceContext(line,batch.plan,available);const authorization=parseVoice(voiceAuthorizationSchema,raw);
 if(Date.parse(authorization.said_at)>Date.parse(now)+60000)fail('The owner words cannot be dated in the future');
 if(new Set(authorization.allocations.map(a=>a.project_id)).size!==authorization.allocations.length)fail('Allocate a shared authorization once per project');
 if(authorization.allocations.reduce((n,a)=>n+a.cap_minor,0)>authorization.cap.amount_minor)fail('The allocations exceed the shared owner authorization');
 const own=authorization.allocations.find(a=>a.project_id===line.project_id),budget=batch.plan.budget;
 if(!own||own.batch_id!==batch.plan.batch_id||own.plan_sha256!==batch.plan_sha256||own.cap_minor!==budget.amount_minor||authorization.cap.scale!==budget.scale||authorization.cap.unit!==budget.unit)fail('The authorization must name this exact batch plan, allocation and credit unit');
 if(batch.authorization){if(batch.authorization.sha256!==authorizationHash)fail('This batch already has immutable authority; its cap cannot be increased');return;}
 batch.authorization={...authorization,sha256:authorizationHash,recorded_by:actor,recorded_at:now};voiceCapacity(line);
}
export function retryVoice(line:Line,batch:VoiceBatch,raw:unknown,actor:string,now:string,available:Availability){
 voiceContext(line,batch.plan,available);
 const r=parseVoice(z.object({job_id:id,after_attempt_id:id,his_words:words,said_at:at,firsthand:z.literal(true)}).strict(),raw);
 const prior=batch.attempts.filter(a=>a.job_id===r.job_id).at(-1);
 if(!batch.authorization||!prior||prior.id!==r.after_attempt_id||!['failed','not_submitted'].includes(prior.state))fail('An explicit retry can name only the latest conclusively failed or unsubmitted attempt');
 if(Date.parse(r.said_at)>Date.parse(now)+60000)fail('The owner words cannot be dated in the future');
 if(batch.retries.some(a=>a.after_attempt_id===prior.id))fail('A retry authorization already exists for this attempt');
 const job=batch.plan.jobs.find(j=>j.job_id===r.job_id)!;
 if(voiceCommitted(batch)+job.quote_minor>batch.plan.budget.amount_minor)fail('The retry would exceed the existing cap; no retry was authorized');
 batch.retries.push({job_id:r.job_id,after_attempt_id:r.after_attempt_id,his_words:r.his_words,said_at:r.said_at,recorded_by:actor,recorded_at:now});voiceCapacity(line);
}
// The permit records an uncertain, fully reserved attempt BEFORE a provider call. Expiry never frees money or permits a retry.
// Replaying a saved permit returns the same attempt, not another dispatch authority. The caller must reconcile it, never submit twice.
export function beginVoice(line:Line,batch:VoiceBatch,raw:unknown,now:string,available:Availability){
 const r=parseVoice(z.object({attempt_id:id,job_id:id,request_sha256:sha}).strict(),raw);
 const old=batch.attempts.find(a=>a.id===r.attempt_id);
 if(old){if(old.job_id!==r.job_id||old.request_sha256!==r.request_sha256)fail('Attempt ID reused for different request bytes');return {attempt:old,replayed:true};}
 voiceContext(line,batch.plan,available);
 const script=nodeFor(line,'script'),mark=activeSkip(line,'script'),settledAt=mark?.created_at||standingOf(line,script,line.current.script)?.approved_at;
 if(!(Date.parse(now)-Date.parse(settledAt||'')>=TAKE_BACK_MS))fail('The Script take-back window is still open; wait for its current approval or skip to settle');
 if(!batch.authorization)fail('Record the owner authorization for this exact batch before spending');
 if(line.voice_batch_active||batch.attempts.some(a=>a.state==='uncertain'))fail('Reconcile the outstanding paid attempt before starting another');
 if(batch.combined)fail('The completed batch was already bound to its review file');
 if(batch.attempts.length>=VOICE_BATCH_LIMITS.attempts)fail('Voice attempt ledger is full');
 const job=batch.plan.jobs.find(j=>j.job_id===r.job_id);if(!job||job.request_sha256!==r.request_sha256)fail('The exact provider request is not in the authorized plan');
 const firstIncomplete=batch.plan.jobs.find(j=>!batch.attempts.some(a=>a.job_id===j.job_id&&a.state==='succeeded'));
 if(firstIncomplete?.job_id!==job.job_id)fail('Run the planned jobs in order, one at a time');
 const prior=batch.attempts.filter(a=>a.job_id===job.job_id).at(-1),retry=prior?batch.retries.find(r=>r.after_attempt_id===prior.id&&!r.used_by):undefined;
 if(prior&&!retry)fail('Another paid attempt needs explicit owner retry authorization, even when budget remains');
 if(voiceCommitted(batch)+job.quote_minor>batch.plan.budget.amount_minor)fail('This attempt would exceed the owner-authorized batch cap');
 const attempt:VoiceAttempt={id:r.attempt_id,job_id:r.job_id,request_sha256:r.request_sha256,reserved_minor:job.quote_minor,created_at:now,expires_at:new Date(Date.parse(now)+VOICE_BATCH_LIMITS.permit_ms).toISOString(),state:'uncertain'};
 batch.attempts.push(attempt);if(retry)retry.used_by=attempt.id;
 line.voice_batch_active={batch_id:batch.plan.batch_id,attempt_id:attempt.id};voiceCapacity(line);return {attempt,replayed:false};
}
export function receiptVoice(line:Line,batch:VoiceBatch,raw:unknown){
 const receipt=parseVoice(voiceReceiptSchema,raw),attempt=batch.attempts.find(a=>a.id===receipt.attempt_id);
 if(!attempt)fail('No retained paid attempt has this ID');
 if(attempt.receipt){if(JSON.stringify(attempt.receipt)!==JSON.stringify(receipt))fail('A different receipt already settled this attempt');return attempt;}
 if(receipt.provider_job_id&&line.voice_batches?.some(b=>b.attempts.some(a=>a!==attempt&&a.receipt?.provider_job_id===receipt.provider_job_id&&b.plan.jobs.find(j=>j.job_id===a.job_id)?.account_ref===batch.plan.jobs.find(j=>j.job_id===attempt.job_id)?.account_ref&&b.plan.jobs.find(j=>j.job_id===a.job_id)?.provider===batch.plan.jobs.find(j=>j.job_id===attempt.job_id)?.provider)))fail('This provider job receipt already belongs to another attempt');
 if(receipt.outcome==='succeeded'&&(!receipt.provider_job_id||!receipt.output_sha256))fail('Successful jobs need their provider job ID and exact output hash');
 if(receipt.outcome==='failed'&&!receipt.provider_job_id)fail('A provider failure needs its provider job ID; uncertain submissions stay reserved');
 if(receipt.outcome==='not_submitted'&&(receipt.provider_job_id!==null||receipt.output_sha256!==null||receipt.charge_minor!==0))fail('An unsubmitted attempt has no provider job, output or charge');
 if(receipt.outcome!=='succeeded'&&receipt.output_sha256!==null)fail('Failed jobs cannot supply a successful output');
 if(Date.parse(receipt.completed_at)<Date.parse(attempt.created_at))fail('The receipt predates the retained attempt');
 // Provider overruns are recorded truthfully and freeze the batch. Never reject the evidence and hide a real charge.
 attempt.receipt=receipt;attempt.state=receipt.outcome;
 if(line.voice_batch_active?.attempt_id===attempt.id&&line.voice_batch_active.batch_id===batch.plan.batch_id)delete line.voice_batch_active;
 voiceCapacity(line);return attempt;
}
export function bindVoice(line:Line,batch:VoiceBatch,raw:unknown,available:Availability){
 voiceContext(line,batch.plan,available);
 const r=parseVoice(z.object({sha256:sha,manifest:z.array(z.object({job_id:id,attempt_id:id,output_sha256:sha}).strict()).min(1).max(40)}).strict(),raw);
 if(!batch.authorization||!voiceComplete(batch)||batch.attempts.some(a=>a.state==='uncertain'))fail('Every planned job must have its own successful receipt before combined review');
 if(voiceCommitted(batch)>batch.plan.budget.amount_minor)fail('A provider charge exceeded the authorized cap; reconcile it with the owner before any further workflow action');
 if(r.manifest.length!==batch.plan.jobs.length||r.manifest.some((m,i)=>m.job_id!==batch.plan.jobs[i].job_id||!batch.attempts.some(a=>a.id===m.attempt_id&&a.job_id===m.job_id&&a.state==='succeeded'&&a.receipt?.output_sha256===m.output_sha256)))fail('The combined manifest must contain each exact successful output in planned order');
 if(batch.combined){if(JSON.stringify({...batch.combined,version_id:undefined})!==JSON.stringify(r))fail('This batch is already bound to a different combined review file');return;}
 batch.combined=r;voiceCapacity(line);
}
export function voiceOfferProblem(line:Line,batchId:string,planHash:string,outputHash:string):string|null {
 const b=line.voice_batches?.find(b=>b.plan.batch_id===batchId);
 if(oneAnimatic(line))return 'This commercial reviews its voice inside its Animatic, so a Voice batch has no step to go to. Put the voice in the next animatic and offer that.';
 if(!b||b.plan_sha256!==planHash||!b.authorization||!voiceComplete(b)||b.attempts.some(a=>a.state==='uncertain')||voiceCommitted(b)>b.plan.budget.amount_minor)return 'Voice batch is not completely receipted within its authorized cap';
 if(!b.combined||b.combined.sha256!==outputHash||b.combined.version_id)return 'Offer the exact combined file bound to this batch, once';
 if(b.plan.plan_version!==line.plan_version||!sameInputs(b.plan.input_versions,dependencies(line,nodeFor(line,'voice')))||(line.current.voice||null)!==b.plan.base_voice_version)return 'Voice or its source inputs changed since this batch was authorized';
 return null;
}

export const voiceOperationSchema=z.discriminatedUnion('op',[
 z.object({op:z.literal('propose'),plan:voicePlanSchema}).strict(),
 z.object({op:z.literal('status'),batch_id:z.string().min(1).max(80)}).strict(),
 z.object({op:z.literal('begin'),batch_id:z.string().min(1).max(80),attempt_id:z.string(),job_id:z.string(),request_sha256:z.string()}).strict(),
 z.object({op:z.literal('receipt'),batch_id:z.string().min(1).max(80),receipt:z.unknown()}).strict(),
 z.object({op:z.literal('bind'),batch_id:z.string().min(1).max(80),sha256:z.string(),manifest:z.unknown()}).strict(),
]);

// This request is an explicit firsthand relay of human words, like reopen. It is not an assertion that the owner tapped a review control.
// Ordinary batch requests cannot carry this operation. Only the authenticated owner browser may relay this separate attestation.
export const voiceOwnerRequestSchema=z.object({kind:z.enum(['batch','retry']),batch_id:id,session:z.string().trim().min(1).max(60),
 source:z.literal('firsthand_owner_chat'),authorization:z.unknown()}).strict().superRefine((v,ctx)=>{
 const schema=v.kind==='batch'?voiceAuthorizationSchema:z.object({job_id:id,after_attempt_id:id,his_words:words,said_at:at,firsthand:z.literal(true)}).strict();
 const parsed=schema.safeParse(v.authorization);if(!parsed.success)ctx.addIssue({code:z.ZodIssueCode.custom,message:'Supply exact firsthand owner words, time and complete authorization scope'});
});
