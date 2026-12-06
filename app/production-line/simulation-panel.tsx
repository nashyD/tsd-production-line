'use client';
import {useState} from 'react';
import {Button} from '../../components/ui/button';
import type {LineData} from '../../server/production-line/store';

// Only mounted in the isolated validation workspace. No provider implementation,
// prompt, credential, or agent instruction is imported into this browser bundle.
export default function SimulationPanel({data,blocked,send}:{data:LineData;blocked:boolean;send:(payload:Record<string,unknown>,success:string)=>Promise<unknown>}) {
  const [selected,setSelected]=useState(''),[loseResponse,setLoseResponse]=useState(false);
  const stages=data.steps.filter(step=>step.role==='clip'),stage=stages.find(step=>step.id===selected)||stages[0],ops=data.line.operations,budget=Object.values(ops?.budgets||{})[0];
  const jobs=(ops?.jobs||[]).filter(job=>job.manifest.stage_id===stage?.id),prior=jobs.at(-1),active=jobs.some(job=>job.billing!=='settled'||job.reconciliation_required);
  const net=(ops?.ledger||[]).reduce((sum,row)=>sum+(row.kind==='charge'?row.amount:-row.amount),0),reserved=(ops?.jobs||[]).reduce((sum,job)=>sum+job.remaining_reservation,0),credits=(amount:number)=>(amount/100).toFixed(2);
  return <details className="line-plan line-simulation"><summary>Test budget & job recovery</summary><p>Simulation only. Test credits have no monetary value. These controls never contact a paid provider or approve a commercial.</p>
    <div className="line-health"><div><span>Test ceiling</span><strong>{credits(budget?.ceiling||0)}</strong></div><div><span>Charged / reserved</span><strong>{credits(net)} / {credits(reserved)}</strong></div><div><span>Available test credits</span><strong>{credits((budget?.ceiling||0)-net-reserved)}</strong></div></div>
    <form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget),ceiling=Math.round(Number(f.get('ceiling'))*100);await send({action:'simulate_budget',ceiling,max_attempts:Number(f.get('attempts')),stage_limits:{...budget?.stage_limits,...Object.fromEntries(stages.map(stage=>[stage.id,ceiling]))}},'Test allowance saved. No real budget was authorized.');}}>
      <div className="form-row"><label>Test credit ceiling<input name="ceiling" type="number" min="0" max="1000000" step="0.01" defaultValue={budget?budget.ceiling/100:10} required/></label><label>Maximum attempts per shot<input name="attempts" type="number" min="1" max="10" defaultValue={budget?.max_attempts||3} required/></label></div><Button disabled={blocked||!stages.length}>Save test allowance</Button>
    </form>
    <label>Simulated shot<select value={stage?.id||''} onChange={e=>setSelected(e.target.value)}>{stages.map(stage=><option key={stage.id} value={stage.id}>{stage.title}</option>)}</select></label>
    <form onSubmit={async e=>{e.preventDefault();if(!stage)return;const f=new FormData(e.currentTarget);await send({action:'simulate_reserve',node_id:stage.id,operation_key:crypto.randomUUID(),max_cost:Math.round(Number(f.get('cost'))*100),diagnosis:prior?{previous_job_id:prior.id,failed_criterion:f.get('criterion'),evidence:f.get('evidence'),cause:f.get('cause'),correction:f.get('correction')}:null},'One simulated job reserved against its exact approved inputs.');}}>
      <label>Maximum test cost<input name="cost" type="number" min="0.01" max="1000000" step="0.01" defaultValue="2" required/></label>
      {prior&&<><p>A retake must explain the preceding result.</p><label>Failed criterion<input name="criterion" required maxLength={2000}/></label><label>Evidence reference<input name="evidence" required maxLength={2000}/></label><label>Diagnosis<input name="cause" required maxLength={2000}/></label><label>Proposed correction<input name="correction" required maxLength={2000}/></label></>}
      <p className="quiet">All exact prerequisites must be approved in this test workspace. An unresolved job keeps its reservation until reconciled.</p><Button disabled={blocked||active||!budget||!stage}>Reserve simulated job</Button>
    </form>
    <label className="line-check"><input type="checkbox" checked={loseResponse} onChange={e=>setLoseResponse(e.target.checked)}/>Lose the response after simulated acceptance</label>
    {[...jobs].reverse().map(job=>{
      const lease=ops?.leases[job.manifest.stage_id],owns=lease?.holder===data.viewer_id&&lease.expires_at>Date.parse(data.server_time),unresolved=['submitting','uncertain'].includes(job.submission),charges=(ops?.ledger||[]).filter(row=>row.job_id===job.id&&row.kind==='charge').map(row=>row.receipt);
      return <article className="review-record" key={job.id}><strong>Attempt {job.attempt} · {job.submission.replaceAll('_',' ')}</strong><p>Execution: {job.execution} · Billing: {job.billing} · Reserved: {credits(job.remaining_reservation)}</p><small>Job {job.id}<br/>Exact manifest {job.manifest.hash.slice(0,16)}…</small>
        {job.reconciliation_required&&<p role="alert">Conflicting provider evidence needs an authoritative reconciliation. No settlement or retake is allowed yet.</p>}
        <div className="line-sim-actions">
          {(job.submission==='reserved'||unresolved)&&<Button variant="outline" disabled={blocked} onClick={()=>send({action:'simulate_lease',node_id:job.manifest.stage_id,ttl_ms:60000},'Test ownership claimed for one minute.')}>Claim test ownership</Button>}
          {job.submission==='reserved'&&<><Button disabled={blocked||!owns} onClick={()=>send({action:'simulate_submit',job_id:job.id,fence:lease?.fence,lose_response:loseResponse},'Submission intent saved. Reconcile the simulated provider receipt.')}>Submit to simulator</Button><Button variant="outline" disabled={blocked} onClick={()=>send({action:'simulate_cancel',job_id:job.id},'Unsubmitted test job cancelled; settle its no-charge receipt.')}>Cancel before submission</Button></>}
          {unresolved&&<><Button disabled={blocked} onClick={()=>send({action:'simulate_reconcile',job_id:job.id},'The original simulated provider receipt is reconciled.')}>Reconcile provider receipt</Button><Button variant="outline" disabled={blocked||!owns} onClick={()=>send({action:'simulate_submit',job_id:job.id,fence:lease?.fence,retry_dispatch:true},'Same simulated job retried with its immutable identity.')}>Retry same simulated job</Button><Button variant="outline" disabled={blocked} onClick={()=>send({action:'simulate_fence_unaccepted',job_id:job.id},'Simulated provider fenced; reconcile its definitive receipt.')}>Close unaccepted test request</Button></>}
          {job.submission==='accepted'&&['queued','running'].includes(job.execution)&&<Button disabled={blocked} onClick={()=>send({action:'simulate_observe',job_id:job.id,observation_id:crypto.randomUUID(),sequence:job.observed_sequence+1,state:'succeeded'},'Simulated terminal observation saved.')}>Record simulated success</Button>}
          {job.billing==='unsettled'&&['succeeded','failed'].includes(job.execution)&&<Button disabled={blocked||job.reconciliation_required} onClick={()=>send({action:'simulate_settle',job_id:job.id,receipt:crypto.randomUUID(),no_charge:charges.length===0,covered_receipts:charges},'Definitive simulated billing receipt saved; remaining test reservation released.')}>Settle test billing</Button>}
        </div>
        {job.submission==='accepted'&&<form onSubmit={async e=>{e.preventDefault();const f=new FormData(e.currentTarget);await send({action:'simulate_charge',job_id:job.id,receipt:crypto.randomUUID(),amount:Math.round(Number(f.get('amount'))*100),kind:f.get('kind')},'Simulated financial receipt saved. No real charge or refund occurred.');}}><div className="form-row"><label>Test amount<input name="amount" type="number" min="0.01" max="1000000" step="0.01" defaultValue="1" required/></label><label>Receipt type<select name="kind"><option value="charge">Charge</option><option value="refund">Refund</option></select></label></div><Button variant="outline" disabled={blocked}>Record test receipt</Button></form>}
      </article>;
    })}
    {!!ops?.pending_financial.length&&<p role="alert">{ops.pending_financial.length} financial receipt(s) await matching charge evidence. They have not released any test allowance.</p>}
    <p className="quiet">Export audit & versions includes job manifests, reservations, provider evidence, charges, refunds and settlement history. This simulator does not create media.</p>
  </details>;
}
