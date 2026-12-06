'use client';
import {useId,useState} from 'react';
import {accountEmail,observedTotal,affordability} from '../../lib/production-line/account-summary';
import type {MeterRow} from '../../lib/production-line/accounts';
import './account-meter.css';

export default function AccountSummary({rows,unavailable=false}:{rows:MeterRow[];unavailable?:boolean}){
 const id=useId(),[selected,setSelected]=useState(rows[0]?.account_id||''),[quote,setQuote]=useState(''),total=observedTotal(rows),row=rows.find(r=>r.account_id===selected);
 return <section className="account-summary" aria-label="Higgsfield balance summary">
  <div className="account-summary-total"><span>{total.known===total.total?'Combined observed balance':'Known balance subtotal'}</span><strong>{total.credits===null?'Not known':total.credits+' HF'}</strong></div>
  <p>{total.known} of {total.total} accounts have a saved reading{total.stale?' · '+total.stale+' stale':''}{total.typed?' · '+total.typed+' owner-entered':''}.</p>
  {unavailable&&<p className="account-summary-care" role="status">PL refresh failed. All figures below are cached; current balances are unknown.</p>}
  {/* The fine print stays one tap away, so on a phone the balance is one line and what waits on him is not pushed down. */}
  <details><summary>About these figures</summary><p>Credits stay in separate accounts. These are dated observations. The page reloads saved readings; it does not poll Higgsfield.</p><p>Pending wallet reservations: unavailable. Reported job costs and local quote passes are not subtracted again. A balance reading authorizes no spend.</p></details>
  <details><summary>Single-account affordability</summary><div className="account-summary-fields">
   <label htmlFor={id+'-account'}>Selected account for estimate<select id={id+'-account'} value={selected} onChange={e=>setSelected(e.target.value)}>{rows.map(r=><option key={r.account_id} value={r.account_id}>{accountEmail(r)}</option>)}</select></label>
   <label htmlFor={id+'-quote'}>Quoted cost (HF)<input id={id+'-quote'} inputMode="decimal" value={quote} onChange={e=>setQuote(e.target.value)} placeholder="e.g. 2.5"/></label>
  </div><p role="status">{affordability(row,quote,unavailable)}</p><p>This selection only compares balances. The active provider spend account is not reported by PL and is not changed here.</p></details>
 </section>;
}
