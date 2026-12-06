'use client';
import {useMemo,useState,type ReactNode} from 'react';
import {formatCredits,creditsFromText} from '../../lib/production-line/accounts';
import {plainText} from '../../lib/production-line/gate';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';
import {Refusal} from './stage-rail';
// CONTRACT D. Take 3s part provides the pure function. At the merge the next line becomes: import {spendFor as fromRules} from '../../lib/production-line/spend';
import {spendFor as fromRules} from '../../lib/production-line/spend';

// Credits on the screen. Every figure here is what sessions reported and what imported receipts confirm, in Higgsfield credits (HF). A cap is a record in
// the owner's words: nothing is reserved, and nothing in this file can open a spend or change whether a step is approved.
// Whatever the function's own types are, the panel hands it the snapshot as it is and reads the answer field by field.
export const spendFor=fromRules as unknown as ((snapshot:unknown)=>unknown)|undefined;

export type Amount={amount_minor:number;scale:number};
export type StepSpend={spent:Amount|null;kept:Amount|null;not_kept:Amount|null;at_risk:Amount|null;bought_before_approval:Amount|null;attempts:number|null};
export type Totals={spent:Amount|null;reported:Amount|null;confirmed:Amount|null;kept:Amount|null;not_kept:Amount|null;at_risk:Amount|null;before_loop:Amount|null;untied:Amount|null};
export type CapSpend={id:string;cap:Amount|null;spent:Amount|null;remaining:Amount|null;over:Amount|null;attempts_used:number|null};
// other_units: the units of the charges the rule left out of every sum because they are not counted in HF. Empty when there were none.
export type Spend={by_step:Record<string,StepSpend>;by_shot:Record<string,{spent:Amount|null;kept:Amount|null}>;totals:Totals;allocations:CapSpend[];other_units:string[]};
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{},list=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
const own=(o:Obj,key:string)=>Object.prototype.hasOwnProperty.call(o,key)?o[key]:undefined;
// An amount is an exact whole number of a fixed scale. Anything else is not known, and what is not known is never drawn as a figure.
export function readAmount(raw:unknown):Amount|null{
 const a=obj(raw),amount=a.amount_minor,scale=a.scale;
 return typeof amount==='number'&&Number.isSafeInteger(amount)&&amount>=0&&typeof scale==='number'&&Number.isInteger(scale)&&scale>=0&&scale<=6?{amount_minor:amount,scale}:null;
}
const count=(v:unknown):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null;
// Two amounts are compared, and one taken from another, in millionths: exact whole numbers whatever scale each was stored at.
const micro=(a:Amount):bigint=>BigInt(a.amount_minor)*BigInt(10**(6-a.scale));
const fromMicro=(value:bigint,scale:number):Amount|null=>{const minor=Number(value/BigInt(10**(6-scale)));return Number.isSafeInteger(minor)?{amount_minor:minor,scale}:null;};
const TOTALS=['spent','reported','confirmed','kept','not_kept','at_risk','before_loop','untied'] as const;
// Take 3 answers one row for every cap a commercial has ever had, ended ones included, in the order they were set. The Site keeps up to this many
// (MAX_ALLOCATIONS in server/production-line/holds.ts), and every one is read: a cap that is cut off here would be said to be unreadable where he decides.
export const CAP_ROWS=100;
// What spendFor returned, read field by field. Null unless it is counted in HF, so two providers' credits can never be read as one sum.
export function readSpend(raw:unknown):Spend|null{
 const s=obj(raw);if(s.unit!=='HF')return null;const totals=obj(s.totals);
 const steps=Object.fromEntries(Object.entries(obj(s.by_step)).slice(0,200).map(([id,v])=>{const x=obj(v);return [id,{spent:readAmount(x.spent),kept:readAmount(x.kept),not_kept:readAmount(x.not_kept),at_risk:readAmount(x.at_risk),bought_before_approval:readAmount(x.bought_before_approval),attempts:count(x.attempts)}];}));
 const shots=Object.fromEntries(Object.entries(obj(s.by_shot)).slice(0,100).map(([id,v])=>[id,{spent:readAmount(obj(v).spent),kept:readAmount(obj(v).kept)}]));
 // Take 3 never sends what remains of a cap as less than nothing. A cap that was passed is worked out here, from the cap and what was spent, and said as an amount over it.
 const caps=list(s.allocations).slice(0,CAP_ROWS).flatMap((item):CapSpend[]=>{const a=obj(item),cap=readAmount(a.cap),spent=readAmount(a.spent),over=cap&&spent&&micro(spent)>micro(cap)?fromMicro(micro(spent)-micro(cap),Math.max(cap.scale,spent.scale)):null;return typeof a.id==='string'&&a.id?[{id:a.id,cap,spent,remaining:over?null:readAmount(a.remaining),over,attempts_used:count(a.attempts_used)}]:[];});
 const others=list(s.other_units).filter((unit):unit is string=>typeof unit==='string'&&/^[A-Z][A-Z0-9_]{1,19}$/.test(unit)).slice(0,8);
 return {by_step:steps,by_shot:shots,totals:Object.fromEntries(TOTALS.map(key=>[key,readAmount(totals[key])])) as Totals,allocations:caps,other_units:others};
}
export function spendOf(snapshot:unknown):Spend|null{
 if(!spendFor||!snapshot)return null;
 try{return readSpend(spendFor(snapshot));}catch{return null;}
}
// The page hands over the snapshot it holds, and the figures are worked out once for each snapshot.
export function useSpend(snapshot:unknown):Spend|null{return useMemo(()=>spendOf(snapshot),[snapshot]);}
export const isNone=(a:Amount|null)=>!!a&&a.amount_minor===0;
export const hf=(a:Amount|null):string|null=>a?formatCredits(a)+' HF':null;
// A figure for a cell: the amount, "none" where the count came to nothing, and plain words where it is not known. Never a digit zero.
export const figure=(a:Amount|null,none='none')=>!a?'not known':isNone(a)?none:hf(a)!;
// Exact addition at the finer of the two scales. Null as soon as one part is not known, so a sum never hides a gap.
export function addAmounts(parts:readonly (Amount|null)[]):Amount|null{
 if(!parts.length||parts.some(p=>!p))return null;const scale=Math.max(...parts.map(p=>p!.scale));let total=0;
 for(const p of parts){total+=p!.amount_minor*10**(scale-p!.scale);if(!Number.isSafeInteger(total))return null;}
 return {amount_minor:total,scale};
}
export const triesWords=(n:number|null)=>n===null?'':n===1?'1 try':n+' tries';
// A job charged in another provider's credits is in no figure and under no cap here. The panel names the unit, so such a job never reads as no spend.
export const otherUnitsWords=(units:readonly string[]):string|null=>units.length?'Some jobs are reported in '+(units.length>1?units.slice(0,-1).join(', ')+' and '+units.at(-1):units[0])+'. They are left out of every HF figure and every cap here. See Reported cost beside each file.':null;

// CONTRACT C. His caps, kept on the line once one is set.
export type Cap={id:string;steps:string[]|'all';cap:Amount|null;attempts:number|null;words:string;set_at:string|null};
export function activeCaps(line:unknown):Cap[]{
 const raw=obj(line).allocations;if(!Array.isArray(raw))return [];
 return raw.flatMap((item):Cap[]=>{
  const a=obj(item),steps=a.steps==='all'?'all' as const:Array.isArray(a.steps)?a.steps.filter((s):s is string=>typeof s==='string'&&s.length<=120).slice(0,200):null,cap=obj(a.cap);
  if(typeof a.id!=='string'||!a.id||a.id.length>160||!steps||(steps!=='all'&&!steps.length)||(a.ended_at!==null&&a.ended_at!==undefined))return [];
  return [{id:a.id,steps,cap:cap.unit==='HF'?readAmount(cap):null,attempts:typeof a.attempts==='number'&&Number.isInteger(a.attempts)&&a.attempts>=1&&a.attempts<=99?a.attempts:null,words:typeof a.words==='string'?plainText(a.words,300).trim():'',set_at:typeof a.set_at==='string'&&Number.isFinite(Date.parse(a.set_at))?a.set_at:null}];
 });
}
// What the caps over a step leave, for the bar and the card beside the file. A session's check is held to every cap that covers the step, so this names
// the one with the least left: a cap that was passed first, by how much, then the smallest remainder. A cap with no try left says so even while credits
// remain under it, since a paid job is refused there. A cap whose figures cannot be read is said as that, and no other cap's figure stands in for it.
// Null with no cap over the step, or with no figures at all.
export function capLeft(spend:Spend|null,caps:readonly Cap[],stepId:string|undefined):string|null{
 const over=stepId?caps.filter(c=>c.steps==='all'||c.steps.includes(stepId)):[];if(!spend||!over.length)return null;
 const rows=over.map(cap=>({cap,used:spend.allocations.find(a=>a.id===cap.id)})),many=over.length>1?[over.length+' caps cover this step']:[];
 if(rows.some(({cap,used})=>!cap.cap||!used||(!used.over&&!used.remaining)||(cap.attempts!==null&&used.attempts_used===null)))return ['a cap on this step could not be read',...many].join(' · ');
 // Least left first: the largest amount over, then the smallest remainder.
 const left=(r:typeof rows[number])=>r.used!.over?-micro(r.used!.over):micro(r.used!.remaining!),tightest=(list:typeof rows)=>list.reduce((a,b)=>left(b)<left(a)?b:a);
 const tight=tightest(rows),spentOut=rows.filter(r=>r.cap.attempts!==null&&r.used!.attempts_used!>=r.cap.attempts),named=(r:typeof rows[number])=>'your '+hf(r.cap.cap)+' cap',parts:string[]=[];
 if(tight.used!.over)parts.push(hf(tight.used!.over)+' over '+named(tight));else if(isNone(tight.used!.remaining))parts.push('nothing left of '+named(tight));else if(!spentOut.length)parts.push(hf(tight.used!.remaining)+' left of '+named(tight));
 if(spentOut.length)parts.push(parts.length&&spentOut.includes(tight)?'no tries left':'no tries left under '+named(tightest(spentOut)));
 return [...parts,...many].join(' · ');
}
// What has been spent at one step so far, in one line. Null while nothing is on record for it.
export function stepLine(spend:Spend|null,stepId:string|undefined):string|null{
 const s=spend&&stepId?own(spend.by_step as Obj,stepId) as StepSpend|undefined:undefined;if(!s||!s.spent||isNone(s.spent))return null;
 const parts=[hf(s.spent)+' spent at this step'+(s.attempts&&s.attempts>1?' in '+triesWords(s.attempts):''),s.kept&&!isNone(s.kept)?hf(s.kept)+' kept':'',s.not_kept&&!isNone(s.not_kept)?hf(s.not_kept)+' not kept':'',s.bought_before_approval&&!isNone(s.bought_before_approval)?hf(s.bought_before_approval)+' bought before approval':''];
 return parts.filter(Boolean).join(' · ');
}
// What the file waiting on him cost, when the session's own record gives no figure and a receipt or report tied to the step does.
export const atRiskHere=(spend:Spend|null,stepId:string|undefined):string|null=>{const s=spend&&stepId?own(spend.by_step as Obj,stepId) as StepSpend|undefined:undefined;return s?.at_risk&&!isNone(s.at_risk)?hf(s.at_risk):null;};
export type CapScope='step'|'shot'|'all';
type CapStep={id:string;shot_id?:string|null};
type Made={ok:true;payload:Record<string,unknown>}|{ok:false;errors:string[]};
// The one request that sets a cap: the steps or "all", an exact amount in HF, an optional number of tries, and his own words.
export function capRequest(scope:CapScope,step:CapStep|undefined,fields:{cap:string;attempts:string;words:string}):Made{
 const errors:string[]=[],amount=creditsFromText(fields.cap),tries=fields.attempts.trim(),words=fields.words.trim();
 const steps=scope==='all'?'all':scope==='shot'?(step?.shot_id?[step.shot_id+':reference',step.shot_id+':clip']:null):step?[step.id]:null;
 if(!steps)errors.push('Pick what the cap covers');
 if(!amount||amount.amount_minor<=0)errors.push('Type the cap as a number of HF, such as 60 or 12.5');
 if(tries&&!/^[1-9]\d?$/.test(tries))errors.push('Tries is a whole number from 1 to 99, or left empty');
 if(!words||words.length>300)errors.push('Say what the cap is for in 1 to 300 characters');
 return errors.length||!steps||!amount?{ok:false,errors}:{ok:true,payload:{action:'set_allocation',steps,cap:{amount_minor:amount.amount_minor,scale:amount.scale,unit:'HF'},...(tries?{attempts:Number(tries)}:{}),words}};
}
export const endCapRequest=(id:string):Record<string,unknown>=>({action:'end_allocation',allocation_id:id});
export function capScope(cap:Pick<Cap,'steps'>,name:(id:string)=>string):string{
 if(cap.steps==='all')return 'Everything in this commercial';const names=cap.steps.map(name);
 return names.length<=2?names.join(' and '):names.slice(0,2).join(', ')+' and '+(names.length-2)+' more';
}
// When a cap began to count, on his own calendar and clock, with a whole hour said as "11 PM". A cap counts the files placed from that moment on, so a cap set after an earlier one was ended starts from nothing.
export const capSince=(iso:string|null):string=>{if(!iso)return '';const at=new Date(Date.parse(iso));return (at.toLocaleDateString('en-GB',{timeZone:'America/New_York',day:'numeric',month:'short'})+', '+at.toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}).replace(':00','')).replace(/\s/g,' ');};
// Ending a cap takes two taps. An ended cap cannot be brought back, and what it counted does not carry to the next one, so the second tap says so first.
export function EndCap({sure,scope,counted,blocked,onAsk,onEnd,onKeep}:{sure:boolean;scope:string;counted:string|null;blocked:boolean;onAsk:()=>void;onEnd:()=>void;onKeep:()=>void}){
 if(!sure)return <button type="button" className="lg-btn lg-btn--sm" disabled={blocked} aria-label={'End the cap on '+scope} onClick={onAsk}><span className="lg-btn-t"><span>End this cap</span></span></button>;
 return <span className="lg-rv-capend" role="group" aria-label={'End the cap on '+scope+'?'}><span role="status">End it? {counted?'The '+counted+' it counted does':'What it counted does'} not carry to a new cap.</span><button type="button" className="lg-btn lg-btn--sm" disabled={blocked} onClick={onEnd}><span className="lg-btn-t"><span>End it</span></span></button><button type="button" className="lg-btn lg-btn--sm lg-btn--quiet" onClick={onKeep}><span className="lg-btn-t"><span>Keep it</span></span></button></span>;
}
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
// lead: what the page puts first in the panel, which is the spend guard's card.
type PanelProps={canCap:boolean;spend:Spend|null;caps:readonly Cap[];shots:readonly {id:string;title:string}[];steps:readonly {id:string;shot_id?:string|null}[];step?:CapStep;stepName:string;shotName:string;name:(id:string)=>string;blocked:boolean;send:Send;refused?:Refused|null;lead?:ReactNode;children?:ReactNode};
// The Credits panel: what was spent and what became of it, per shot, what could not be tied to a step, his caps with what remains, and one small form.
// The account meter and the typed balance are handed in by the page and sit beneath.
export default function CreditsPanel({canCap,spend,caps,shots,steps,step,stepName,shotName,name,blocked,send,refused,lead,children}:PanelProps){
 const [scope,setScope]=useState<CapScope>('step'),[cap,setCap]=useState(''),[attempts,setAttempts]=useState(''),[words,setWords]=useState(''),[errors,setErrors]=useState<string[]>([]),[ending,setEnding]=useState('');
 const at=!step?'all':scope==='shot'&&!step.shot_id?'step':scope,what=at==='all'?'everything':at==='shot'?shotName:stepName,t=spend?.totals;
 const known=!!t?.spent&&!isNone(t.spent),early=spend?addAmounts([spend.totals.before_loop,spend.totals.untied]):null,ahead=spend?addAmounts(Object.values(spend.by_step).map(s=>s.bought_before_approval)):null;
 const others=spend?steps.filter(s=>!s.shot_id&&spend.by_step[s.id]?.spent&&!isNone(spend.by_step[s.id].spent)):[],elsewhere=otherUnitsWords(spend?.other_units||[]);
 const choices:[CapScope,string,string][]=[...(step?[['step',stepName,'this step only'] as [CapScope,string,string]]:[]),...(step?.shot_id?[['shot',shotName,'its reference and its clip'] as [CapScope,string,string]]:[]),['all','Everything','every step of this commercial']];
 async function save(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();if(blocked)return;const made=capRequest(at,step,{cap,attempts,words});if(!made.ok){setErrors(made.errors);return;}setErrors([]);
  if(await send(made.payload,'Cap saved for '+what+'. It is a record in your words. Nothing is reserved.')){setCap('');setAttempts('');setWords('');}
 }
 return <section className="lg-rv-credits" aria-label="Credits">
  {lead}
  {spend&&known&&t?<>
   <dl className="lg-rv-figs" aria-label="Credits in this commercial">
    <div className="is-main"><dt>Spent</dt><dd>{figure(t.spent)}</dd><small>{[t.confirmed&&!isNone(t.confirmed)?hf(t.confirmed)+' confirmed by receipt':'',t.reported&&!isNone(t.reported)?hf(t.reported)+' reported by a session':''].filter(Boolean).join(' · ')||'as reported'}</small></div>
    <div><dt>Kept</dt><dd>{figure(t.kept)}</dd><small>on versions you approved</small></div>
    <div><dt>Not kept</dt><dd>{figure(t.not_kept)}</dd><small>sent back, or replaced unapproved</small></div>
    <div><dt>At risk</dt><dd>{figure(t.at_risk)}</dd><small>on files you have not decided</small></div>
    <div><dt>Bought before approval</dt><dd>{figure(ahead)}</dd><small>jobs sent before everything above their step was approved</small></div>
   </dl>
   {shots.length>0&&<table className="lg-rv-spendrows"><thead><tr><th scope="col">Shot</th><th scope="col">Spent</th><th scope="col">Kept</th></tr></thead><tbody>
    {shots.map((shot,i)=>{const row=own(spend.by_shot as Obj,shot.id) as Spend['by_shot'][string]|undefined;return <tr key={shot.id}><th scope="row">Shot {i+1}<span>{plainText(shot.title,80)}</span></th><td>{row?figure(row.spent,'nothing reported'):'nothing reported'}</td><td>{row&&row.spent&&!isNone(row.spent)?figure(row.kept):''}</td></tr>;})}
    {others.map(s=><tr key={s.id}><th scope="row">{name(s.id)}</th><td>{figure(spend.by_step[s.id].spent)}</td><td>{figure(spend.by_step[s.id].kept)}</td></tr>)}
   </tbody></table>}
   <p className="lg-rv-untied"><span>Before the loop or not tied to a step</span><b>{figure(early)}</b>{early&&!isNone(early)&&<small>{[t.before_loop&&!isNone(t.before_loop)?hf(t.before_loop)+' made before the loop':'',t.untied&&!isNone(t.untied)?hf(t.untied)+' not tied to a step':''].filter(Boolean).join(' · ')}</small>}</p>
  </>:<p className="lg-rv-quiet lg-rv-nospend">{elsewhere?'No spend in HF is on record for this commercial yet.':'No spend is on record for this commercial yet. Figures appear here once a session reports a job or a receipt is brought in.'}</p>}
  {elsewhere&&<p className="lg-rv-quiet lg-rv-otherunits" role="note">{elsewhere}</p>}
  <h3>Your caps</h3>
  {caps.length>0?<ul className="lg-rv-caps" aria-label="Caps in place">{caps.map(c=>{const used=spend?.allocations.find(a=>a.id===c.id);return <li key={c.id}>
   <b>“{c.words||'A cap with no words'}”</b><small>{[capScope(c,name),c.set_at?'counts files placed since '+capSince(c.set_at):''].filter(Boolean).join(' · ')}</small>
   <span className="lg-num">{[c.cap?hf(c.cap)+' cap':'cap not readable',used?.spent?(isNone(used.spent)?'nothing spent yet':hf(used.spent)+' spent'):'',used?.over?hf(used.over)+' over the cap':used?.remaining?(isNone(used.remaining)?'nothing left':hf(used.remaining)+' left'):'',c.attempts?(used&&used.attempts_used!==null?(used.attempts_used===0?'none':String(used.attempts_used))+' of '+triesWords(c.attempts)+' used':'up to '+triesWords(c.attempts)):''].filter(Boolean).join(' · ')}</span>
   {canCap&&<EndCap sure={ending===c.id} scope={capScope(c,name)} counted={used?.spent&&!isNone(used.spent)?hf(used.spent):null} blocked={blocked} onAsk={()=>setEnding(c.id)} onEnd={()=>{setEnding('');void send(endCapRequest(c.id),'Cap ended. It stays in the history.');}} onKeep={()=>setEnding('')}/>}<Refusal said={refusedAt(refused,'end_allocation',c.id)}/>
  </li>;})}</ul>:<p className="lg-rv-quiet">No cap is set. Sessions spend under what you told them in chat.</p>}
  {canCap&&<form className="lg-card lg-rv-place lg-rv-capform" aria-label="Set a cap" onSubmit={save}>
   <p className="lg-card-k">Set a cap</p>
   <div className="lg-rv-placerows" role="radiogroup" aria-label="What the cap covers">{choices.map(([value,label,detail])=><label key={value} className="lg-rv-placerow"><input type="radio" name="cap_scope" value={value} checked={at===value} onChange={()=>setScope(value)}/><span className="lg-rv-placename">{label}</span><span className="lg-rv-placewhy">{detail}</span></label>)}</div>
   <div className="lg-rv-caprow"><label className="lg-rv-holdwhy">Cap, in HF<input name="cap" aria-label="Cap in HF" inputMode="decimal" value={cap} required autoComplete="off" placeholder="60" onChange={e=>setCap(e.currentTarget.value)}/></label><label className="lg-rv-holdwhy">Tries, if you want a limit<input name="attempts" aria-label="Most tries, if you want a limit" inputMode="numeric" value={attempts} autoComplete="off" placeholder="3" onChange={e=>setAttempts(e.currentTarget.value)}/></label></div>
   <label className="lg-rv-holdwhy">In your words<input name="words" aria-label="What the cap is for, in your words" value={words} maxLength={300} required autoComplete="off" placeholder="Up to 60 HF for the three references" onChange={e=>setWords(e.currentTarget.value)}/></label>
   {errors.length>0&&<ul className="lg-rv-errors" role="alert">{errors.map(e=><li key={e}>{e}</li>)}</ul>}
   <Refusal said={refusedAt(refused,'set_allocation')}/>
   <button type="submit" className="lg-btn lg-btn--sm" disabled={blocked||!cap.trim()||!words.trim()}><span className="lg-btn-t"><span>{blocked?'Check your last save first':!cap.trim()?'Type a cap in HF':!words.trim()?'Say what it is for':'Set a cap for '+what}</span></span></button>
  </form>}
  {children}
  <p className="lg-rv-quiet">Figures are what sessions reported and what receipts confirm, in HF. A cap is a record in your words: nothing is reserved, and paid generation here stays off.</p>
 </section>;
}
