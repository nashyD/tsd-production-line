import {voiceAttemptFence,voiceAuthorizationFence,voiceReceiptFence,type VoiceFence} from '../../lib/production-line/voice-batch-fences';
export type {VoiceFence} from '../../lib/production-line/voice-batch-fences';
import {z} from 'zod';
import {RuleError,type Line,type Availability} from '../../lib/production-line/model';
import {voiceOperationSchema,voiceAuthorizationSchema,voiceOwnerRequestSchema,parseVoice,proposeVoice,authorizeVoice,retryVoice,beginVoice,receiptVoice,bindVoice,voiceBatch,type VoiceBatch} from '../../lib/production-line/voice-batch';
import {requestHash} from './store';

export const voiceBatchActions=new Set(['relay_voice_batch','authorize_voice_batch','authorize_voice_retry','relay_voice_authorization']);
export async function prepareVoiceBatch(raw:Record<string,unknown>,line:Line,available:Availability,actor:string,now:string){
 const schema=z.object({project_id:z.string(),mode:z.literal('pilot'),event_id:z.string(),expected_revision:z.number().int().nonnegative(),action:z.enum(['relay_voice_batch','authorize_voice_batch','authorize_voice_retry','relay_voice_authorization']),payload:z.unknown()}).strict();
 const b=parseVoice(schema,raw);let batch:VoiceBatch,fence:VoiceFence|undefined,permit:unknown;
 if(b.action==='relay_voice_batch'){
  const op=parseVoice(voiceOperationSchema,b.payload);
  if(op.op==='propose')batch=proposeVoice(line,op.plan,await requestHash(op.plan),actor,now,available);
  else {
   batch=voiceBatch(line,op.batch_id);
   if(op.op==='begin'){
    const started=beginVoice(line,batch,{attempt_id:op.attempt_id,job_id:op.job_id,request_sha256:op.request_sha256},now,available);
    if(!started.replayed)fence=voiceAttemptFence(batch,started.attempt.reserved_minor);
    permit={...started,dispatch_once:!started.replayed,warning:'Never submit twice after a lost reply. Reconcile the retained attempt and provider receipt; expiration does not release it.'};
   }else if(op.op==='receipt'){const attempt=receiptVoice(line,batch,op.receipt);fence=voiceReceiptFence(batch,attempt.id,line.project_id);}
   else if(op.op==='bind')bindVoice(line,batch,{sha256:op.sha256,manifest:op.manifest},available);
  }
 }else {
  const relayed=b.action==='relay_voice_authorization',p=relayed?parseVoice(voiceOwnerRequestSchema,b.payload):parseVoice(z.object({batch_id:z.string(),authorization:z.unknown()}).strict(),b.payload);batch=voiceBatch(line,p.batch_id);
  if(b.action==='authorize_voice_batch'||(relayed&&'kind' in p&&p.kind==='batch')){
   const authorization=parseVoice(voiceAuthorizationSchema,p.authorization),alreadyAuthorized=!!batch.authorization;
   authorizeVoice(line,batch,authorization,await requestHash(authorization),actor,now,available);
   if(relayed&&!alreadyAuthorized)batch.authorization!.relayed={session:'session' in p?String(p.session):'',by:actor};fence=voiceAuthorizationFence(batch,line.project_id);
  }else retryVoice(line,batch,p.authorization,actor,now,available);
 }
 return {fence,result:{batch,...(permit?{permit}:{}),creates_approval:false},details:{batch_id:batch.plan.batch_id,plan_sha256:batch.plan_sha256,action:b.action,payload:b.payload,creates_approval:false}};
}
