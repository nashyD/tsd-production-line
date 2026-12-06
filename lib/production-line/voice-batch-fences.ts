import type {VoiceBatch} from './voice-batch';
export type VoiceFence={sql:string;binds:(string|number)[]};
// D1 evaluates these predicates inside the same CAS statement as the line write. A read followed by a write would
// allow two projects to spend at once or reuse the same human authorization with changed allocations.
export function voiceAttemptFence(batch:VoiceBatch,reservation:number):VoiceFence{
 const auth=batch.authorization!;
 return {sql:`NOT EXISTS (SELECT 1 FROM production_lines AS vb_lock WHERE json_extract(vb_lock.data,'$.voice_batch_active') IS NOT NULL)
 AND COALESCE((SELECT SUM(COALESCE(json_extract(attempt.value,'$.receipt.charge_minor'),json_extract(attempt.value,'$.reserved_minor')))
 FROM production_lines AS vb_line, json_each(vb_line.data,'$.voice_batches') AS vb,
 json_each(vb.value,'$.attempts') AS attempt WHERE json_extract(vb.value,'$.authorization.reference')=?),0)+?<=?`,
 binds:[auth.reference,reservation,auth.cap.amount_minor]};
}
export function voiceAuthorizationFence(batch:VoiceBatch,project:string):VoiceFence{
 const a=batch.authorization!;
 return {sql:`NOT EXISTS (SELECT 1 FROM production_lines AS vb_line, json_each(vb_line.data,'$.voice_batches') AS vb
 WHERE json_extract(vb.value,'$.authorization.reference')=? AND
 (json_extract(vb.value,'$.authorization.sha256')<>? OR
 (vb_line.project_id=? AND json_extract(vb.value,'$.plan.batch_id')<>?)))`,binds:[a.reference,a.sha256,project,batch.plan.batch_id]};
}

export function voiceReceiptFence(batch:VoiceBatch,attemptId:string,project:string):VoiceFence|undefined{
 const attempt=batch.attempts.find(a=>a.id===attemptId)!,receipt=attempt.receipt,job=batch.plan.jobs.find(j=>j.job_id===attempt.job_id)!;
 if(!receipt?.provider_job_id)return;
 return {sql:`NOT EXISTS (SELECT 1 FROM production_lines AS receipt_line,
 json_each(receipt_line.data,'$.voice_batches') AS receipt_batch,
 json_each(receipt_batch.value,'$.attempts') AS receipt_attempt,
 json_each(receipt_batch.value,'$.plan.jobs') AS receipt_job
 WHERE json_extract(receipt_attempt.value,'$.receipt.provider_job_id')=?
 AND json_extract(receipt_job.value,'$.job_id')=json_extract(receipt_attempt.value,'$.job_id')
 AND json_extract(receipt_job.value,'$.provider')=? AND json_extract(receipt_job.value,'$.account_ref')=?
 AND NOT (receipt_line.project_id=? AND json_extract(receipt_batch.value,'$.plan.batch_id')=? AND json_extract(receipt_attempt.value,'$.id')=?))`,
 binds:[receipt.provider_job_id,job.provider,job.account_ref,project,batch.plan.batch_id,attempt.id]};
}
