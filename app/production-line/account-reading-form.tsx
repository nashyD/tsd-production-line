'use client';
import {useState} from 'react';
import {DEFAULT_ACCOUNTS,typedReading,type Account,type Credits} from '../../lib/production-line/accounts';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';
import {Refusal} from './stage-rail';

// The owner types what one Higgsfield account shows right now. The page sends the account, the exact number and an optional plan name;
// the server stamps the time and records that he typed it. A typed balance is a reading. It reserves nothing and authorizes no spend.
export type ReadingRequest={action:'record_account_reading';account_id:string;credits:Credits;plan?:string};
export function readingRequest(fields:{account_id:string;credits:string;plan?:string},now:number,accounts:readonly Account[]=DEFAULT_ACCOUNTS):{ok:true;payload:ReadingRequest}|{ok:false;errors:string[]}{
 const plan=(fields.plan||'').trim(),made=typedReading({account_id:fields.account_id,credits:fields.credits,plan:plan||null},now,accounts);
 return made.ok?{ok:true,payload:{action:'record_account_reading',account_id:made.reading.account_id,credits:made.reading.credits,...(made.reading.plan?{plan:made.reading.plan}:{})}}:{ok:false,errors:made.errors};
}
export default function AccountReadingForm({blocked,send,accounts=DEFAULT_ACCOUNTS,refused}:{blocked:boolean;send:(payload:Record<string,unknown>,success:string)=>Promise<unknown>;accounts?:readonly Account[];refused?:Refused|null}){
 const [account,setAccount]=useState(''),[credits,setCredits]=useState(''),[plan,setPlan]=useState(''),[errors,setErrors]=useState<string[]>([]);
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(blocked)return;const made=readingRequest({account_id:account,credits,plan},Date.now(),accounts);
  if(!made.ok){setErrors(made.errors);return;}setErrors([]);
  if(await send(made.payload,'Balance saved for '+(accounts.find(a=>a.id===account)?.name||account)+'. It is shown as typed by you.')){setCredits('');setPlan('');}
 }
 return <form className="lg-rv-reading" onSubmit={save} aria-label="Type a balance">
  <h3>Type a balance</h3><p className="lg-rv-quiet">Type what the account shows right now. It is saved as a reading typed by you, with the time it was saved.</p>
  <div className="lg-rv-readingrow"><label>Account<select aria-label="Account" value={account} required onChange={e=>setAccount(e.currentTarget.value)}><option value="">Choose an account</option>{accounts.map(a=><option key={a.id} value={a.id}>{a.name}{a.note?' · '+a.note:''}</option>)}</select></label>
  <label>Credits (HF)<input aria-label="Credits in HF" inputMode="decimal" value={credits} required placeholder="2199.75" autoComplete="off" onChange={e=>setCredits(e.currentTarget.value)}/></label>
  <label>Plan, if shown<input aria-label="Plan name, if shown" value={plan} maxLength={30} placeholder="Ultra" autoComplete="off" onChange={e=>setPlan(e.currentTarget.value)}/></label></div>
  {errors.length>0&&<ul className="lg-rv-errors" role="alert">{errors.map(e=><li key={e}>{e}</li>)}</ul>}
  <Refusal said={refusedAt(refused,'record_account_reading')}/>
  <button type="submit" className="lg-btn lg-btn--sm" disabled={blocked||!account||!credits.trim()}><span className="lg-btn-t"><span>Save balance</span></span></button>
 </form>;
}
