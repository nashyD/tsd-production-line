'use client';
import type {Line} from '../../lib/production-line/model';
import {voiceCommitted,voiceComplete} from '../../lib/production-line/voice-batch';

// Read-only visibility. Budget authority and provider evidence never tick a creative review criterion.
export default function VoiceBatches({line}:{line:Line}){
 const batches=line.voice_batches||[];
 if(!batches.length)return null;
 return <section aria-label="Voice batches" className="line-audit"><h3>Voice batches</h3>
  <p className="quiet">One planned job at a time. A complete batch is offered as one review file. Spending authorization does not approve its voices.</p>
  {batches.map(batch=>{
   const {plan,authorization}=batch,show=(n:number)=>(n/10**plan.budget.scale).toLocaleString()+' '+plan.budget.unit;
   const unknown=batch.attempts.filter(a=>a.state==='uncertain');
   return <details key={plan.batch_id} className="line-plan"><summary>{plan.purpose} · {batch.combined?.version_id?'offered for review':unknown.length?'awaiting provider reconciliation':voiceComplete(batch)?'complete, ready to combine':authorization?'authorized, in progress':'awaiting spending authorization'}</summary>
    <p>{show(voiceCommitted(batch))} charged or reserved of {show(plan.budget.amount_minor)}. Retries need explicit authorization and count toward this cap.</p>
    <p><small>Batch {plan.batch_id} · plan {batch.plan_sha256}</small></p>
    {authorization&&<><p>Authorization {authorization.reference} · {authorization.relayed?'relayed from firsthand owner chat by '+authorization.relayed.session:'recorded by '+authorization.recorded_by} · said {authorization.said_at}</p><blockquote>{authorization.his_words}</blockquote><p className="quiet">Recorded as spending authority for this exact plan. No creative approval was recorded.</p></>}
    {unknown.length>0&&<p role="status">A provider result is uncertain. Its full quote stays reserved and all further batch jobs wait for evidence. An expired permit is not permission to retry.</p>}
    <ol>{plan.jobs.map(job=>{const attempts=batch.attempts.filter(a=>a.job_id===job.job_id);return <li key={job.job_id}><strong>{job.speaker} · {job.job_id}</strong><p>{job.text}</p><small>{job.provider} · {job.model} · voice {job.voice_id} · quote {show(job.quote_minor)}</small>{attempts.map(a=><p key={a.id}>Attempt {a.id}: {a.state} · {show(a.receipt?.charge_minor??a.reserved_minor)}{a.receipt&&<small> · provider job {a.receipt.provider_job_id||'not submitted'} · receipt SHA-256 {a.receipt.receipt_sha256}</small>}</p>)}</li>;})}</ol>
    <p className="quiet">Receipt identities and charges are producer-attested provider evidence, not independently verified account readings.</p>
    {batch.combined&&<p>Combined file SHA-256 {batch.combined.sha256}{batch.combined.version_id&&<> · <a href={'/production-line?project_id='+encodeURIComponent(line.project_id)+'&step=voice&v='+encodeURIComponent(batch.combined.version_id)}>Open the combined Voice review</a></>}</p>}
   </details>;
  })}
 </section>;
}
