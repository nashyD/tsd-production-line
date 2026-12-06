'use client';
import {useState} from 'react';
import {plainText} from '../../lib/production-line/gate';
import {Glyph,Refusal} from './stage-rail';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';

// CONTRACT B. A hold is the owner telling sessions to stop placing files at the steps he names. It stops sessions only: it never changes what he may
// do on this page and never changes whether a step is approved. Nothing in this file reads or writes a decision.
export type Hold={id:string;steps:string[]|'all';reason:string;set_at:string|null};
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{};
// line.holds is there only once a hold has been set. Each is read field by field; one that was lifted, or that cannot be read, is passed over.
export function activeHolds(line:unknown):Hold[]{
 const raw=obj(line).holds;if(!Array.isArray(raw))return [];
 return raw.flatMap((item):Hold[]=>{
  const h=obj(item),steps=h.steps==='all'?'all' as const:Array.isArray(h.steps)?h.steps.filter((s):s is string=>typeof s==='string'&&s.length<=120).slice(0,200):null,reason=typeof h.reason==='string'?plainText(h.reason,300).trim():'';
  if(typeof h.id!=='string'||!h.id||h.id.length>160||!steps||(steps!=='all'&&!steps.length)||(h.lifted_at!==null&&h.lifted_at!==undefined))return [];
  return [{id:h.id,steps,reason:reason||'no reason given',set_at:typeof h.set_at==='string'&&Number.isFinite(Date.parse(h.set_at))?h.set_at:null}];
 });
}
export const holdOn=(holds:readonly Hold[],stepId:string|undefined):Hold|null=>stepId?holds.find(h=>h.steps==='all'||h.steps.includes(stepId))||null:null;
// The reason each held step is on hold, by step ID, for the rail and the line map.
export function heldSteps(holds:readonly Hold[],stepIds:readonly string[]):Record<string,string>{const out:Record<string,string>={};for(const id of stepIds){const hold=holdOn(holds,id);if(hold)out[id]=hold.reason;}return out;}
export const holdLine=(reason:string)=>'On hold: '+reason+' · sessions cannot place files here';
export function holdScope(hold:Pick<Hold,'steps'>,name:(id:string)=>string):string{
 if(hold.steps==='all')return 'Everything in this commercial';const names=hold.steps.map(name);
 return names.length<=2?names.join(' and '):names.slice(0,2).join(', ')+' and '+(names.length-2)+' more';
}
const day=(iso:string|null)=>iso?new Date(Date.parse(iso)).toLocaleDateString('en-GB',{timeZone:'America/New_York',day:'numeric',month:'short'}).replace(/\s/g,' '):'';
export type HoldScope='step'|'shot'|'all';
type HoldStep={id:string;shot_id?:string|null};
// The one request that sets a hold: the steps, or "all", and a short reason in his words. Null while there is nothing to send.
export function holdRequest(scope:HoldScope,step:HoldStep|undefined,reason:string):Record<string,unknown>|null{
 const words=reason.trim();if(!words||words.length>300)return null;
 const steps=scope==='all'?'all':scope==='shot'?(step?.shot_id?[step.shot_id+':reference',step.shot_id+':clip']:null):step?[step.id]:null;
 return steps?{action:'set_hold',steps,reason:words}:null;
}
export const liftRequest=(holdId:string):Record<string,unknown>=>({action:'lift_hold',hold_id:holdId});
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
const LIFTED='Hold lifted. Sessions may place files there again.';
// Shot S2a on a held step, beside the file. Lifting takes one tap and lifts the whole hold it belongs to.
export function HoldLine({hold,stepId,name,blocked,send,refused}:{hold:Hold;stepId:string;name:(id:string)=>string;blocked:boolean;send:Send;refused?:Refused|null}){
 const wider=hold.steps==='all'||hold.steps.some(id=>id!==stepId);
 return <><div className="lg-banner lg-rv-hold" role="note"><Glyph name="hold"/><span><b>On hold: {hold.reason}</b> · sessions cannot place files here{wider&&<span className="lg-rv-holdscope"> This hold covers {hold.steps==='all'?'everything in this commercial':holdScope(hold,name)}.</span>}</span><button type="button" className="lg-btn lg-btn--sm" disabled={blocked} onClick={()=>{void send(liftRequest(hold.id),LIFTED);}}><span className="lg-btn-t"><span>Lift hold</span></span></button></div><Refusal said={refusedAt(refused,'lift_hold',hold.id)}/></>;
}
type ControlProps={step?:HoldStep;stepName:string;shotName:string;holds:readonly Hold[];name:(id:string)=>string;blocked:boolean;send:Send;refused?:Refused|null};
// The quiet control in Tools: hold one step, a shot or everything, with a short reason, and lift any hold that is in place.
export default function HoldControl({step,stepName,shotName,holds,name,blocked,send,refused}:ControlProps){
 const [scope,setScope]=useState<HoldScope>('step'),[reason,setReason]=useState('');
 const at=scope==='shot'&&!step?.shot_id?'step':scope,request=holdRequest(at,step,reason),what=at==='all'?'everything':at==='shot'?shotName:stepName;
 const choices:[HoldScope,string,string][]=[['step',stepName,'this step only'],...(step?.shot_id?[['shot',shotName,'its reference and its clip'] as [HoldScope,string,string]]:[]),['all','Everything','every step of this commercial']];
 async function hold(e:React.FormEvent<HTMLFormElement>){e.preventDefault();if(!request||blocked)return;if(await send(request,'On hold: '+what+'. Sessions cannot place files there. Nothing you can do here has changed.'))setReason('');}
 return <section className="lg-rv-holds" aria-label="Holds">
  <p className="lg-rv-quiet">A hold stops sessions placing files at the steps you name. It changes nothing you can do here, and it never changes whether a step is approved.</p>
  {holds.length>0?<ul className="lg-rv-holdlist" aria-label="Holds in place">{holds.map(h=><li key={h.id}><Glyph name="hold"/><span><b>{h.reason}</b><small>{[holdScope(h,name),h.set_at?'since '+day(h.set_at):''].filter(Boolean).join(' · ')}</small></span><button type="button" className="lg-btn lg-btn--sm" disabled={blocked} aria-label={'Lift the hold on '+holdScope(h,name)} onClick={()=>{void send(liftRequest(h.id),LIFTED);}}><span className="lg-btn-t"><span>Lift hold</span></span></button><Refusal said={refusedAt(refused,'lift_hold',h.id)}/></li>)}</ul>:<p className="lg-rv-quiet">No hold is in place.</p>}
  <form className="lg-card lg-rv-place lg-rv-holdform" aria-label="Set a hold" onSubmit={hold}>
   <p className="lg-card-k">Hold</p>
   <div className="lg-rv-placerows" role="radiogroup" aria-label="What to hold">{choices.map(([value,label,detail])=><label key={value} className="lg-rv-placerow"><input type="radio" name="hold_scope" value={value} checked={at===value} onChange={()=>setScope(value)}/><span className="lg-rv-placename">{label}</span><span className="lg-rv-placewhy">{detail}</span></label>)}</div>
   <label className="lg-rv-holdwhy">Reason, in a few words<input name="reason" aria-label="Reason for the hold" value={reason} maxLength={300} required autoComplete="off" placeholder="Waiting on the client’s logo" onChange={e=>setReason(e.currentTarget.value)}/></label>
   <Refusal said={refusedAt(refused,'set_hold')}/>
   <button type="submit" className="lg-btn lg-btn--sm" disabled={blocked||!request}><span className="lg-btn-t"><span>{blocked?'Check your last save first':!reason.trim()?'Give a reason to hold':'Hold '+what}</span></span></button>
  </form>
 </section>;
}
