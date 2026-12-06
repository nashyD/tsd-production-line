'use client';
import {useEffect,useRef,useState} from 'react';
import {Glyph} from '../stage-rail';
import AccountReadingForm from '../account-reading-form';
import {accountEmail,balanceStatus,checkedAt} from '../../../lib/production-line/account-summary';
import {planWords,readingFlags,resetWords,type MeterRow,type Reading} from '../../../lib/production-line/accounts';
import {eventPrefix} from '../../../lib/production-line/rollout';
import {notSetUp} from '../../../lib/production-line/pending-save';

// The accounts sheet of the home page: each Higgsfield account's last reading, who reported it and when, and the same form the review
// page has for typing a balance. A typed balance is a reading of an account. It reserves nothing, authorizes no spend and decides nothing
// about any commercial. It is the one thing this page ever sends, and it goes to a commercial that is open, in the owner's own name.
export type SheetAnswer={status:number;json:Record<string,unknown>|null};
export type ReadingPost={path:string;body:{project_id:string;mode:'pilot';event_id:string;action:'record_account_reading';account_id:unknown;credits:unknown;plan?:unknown}};
// The request for one typed balance, built field by field. Its ID starts with the commercial's own prefix, so it can only ever be this commercial's request.
export function readingPost(projectId:string,payload:Record<string,unknown>,unique:string):ReadingPost {
 return {path:'/api/production-line?project_id='+encodeURIComponent(projectId),body:{project_id:projectId,mode:'pilot',event_id:eventPrefix(projectId)+unique,action:'record_account_reading',account_id:payload.account_id,credits:payload.credits,...(payload.plan===undefined?{}:{plan:payload.plan})}};
}
// The commercial a typed balance is sent to: one in review if there is one, or one at evidence intake. A closed commercial takes nothing.
// One whose record the Site could read comes before one it could not.
export const openCommercial=(commercials:readonly {project_id:string;stage:string;unread?:true;delivered?:true}[]):string|null=>{const open=(stage:string,read:boolean)=>commercials.find(c=>c.stage===stage&&!c.delivered&&(!read||!c.unread));return (open('review',true)||open('intake',true)||open('review',false)||open('intake',false))?.project_id||null;};
async function post(request:ReadingPost):Promise<SheetAnswer> {
 try {
  // Redirects are never followed: a signed-out save is reported as signed out and goes nowhere else.
  const response=await fetch(request.path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(request.body),cache:'no-store',credentials:'same-origin',redirect:'manual'});
  if(response.type==='opaqueredirect') return {status:401,json:null};
  let parsed:unknown=null;try {parsed=await response.json();} catch { /* An answer that is not JSON is reported by its status. */ }
  return {status:response.status,json:parsed&&typeof parsed==='object'&&!Array.isArray(parsed)?parsed as Record<string,unknown>:null};
 } catch {return {status:0,json:null};}
}
// One press of Save balance. held is the request that has had no answer yet: the same balance pressed again goes under the request ID it was
// first sent with, so however many times it is pressed it is saved once. An answer from the Site, whatever it says, ends that request.
export type Held={key:string;request:ReadingPost};
export type Sent={saved:true;readings:Reading[];server_time:string|null;json:Record<string,unknown>}|{saved:false;problem:string};
export async function sendReading(target:string,payload:Record<string,unknown>,held:{current:Held|null},send:(request:ReadingPost)=>Promise<SheetAnswer>,unique:()=>string=()=>crypto.randomUUID()):Promise<Sent> {
 const key=target+'\n'+JSON.stringify(payload),request=held.current?.key===key?held.current.request:readingPost(target,payload,unique());
 held.current={key,request};
 const out=await send(request),readings=out.json?.account_readings;
 if(out.status===200&&out.json&&Array.isArray(readings)) {held.current=null;return {saved:true,readings:readings as Reading[],server_time:typeof out.json.server_time==='string'?out.json.server_time:null,json:out.json};}
 // A database that has not received the readings table says so with 503 and saves nothing. That is an answer in the Site's own words, and it ends the request.
 if(notSetUp(out.status,out.json?.error)) {held.current=null;return {saved:false,problem:String(out.json?.error).trim()};}
 // No answer, or a fault that may pass: the request is kept and the same one goes again on the next press.
 if(out.status===0||out.status>=500) return {saved:false,problem:'The Site did not answer, so it is not known whether the balance was saved. Press Save balance again: the same request is sent and it is saved once.'};
 held.current=null;
 if(out.status===401) return {saved:false,problem:'Signed out. Nothing was saved. Reload this page, sign in and type it again.'};
 const said=typeof out.json?.error==='string'?out.json.error.trim().replace(/\.$/,''):'';
 return {saved:false,problem:(said||'The Site answered with HTTP '+out.status)+'. Nothing was saved.'};
}
// What must be said beside a number that may no longer be true.
export function sheetFlags(row:MeterRow):{glyph:string;text:string}[] {
 if(row.no_reading) return [];
 const said=readingFlags(row).filter(words=>words!=='stale reading').map(words=>({glyph:'caution',text:words.charAt(0).toUpperCase()+words.slice(1)}));
 return row.freshness==='old'||row.freshness==='stale'?[...said,{glyph:'clock',text:'Old reading. This number is '+(row.age||'').replace(/ ago$/,'')+' old'}]:said;
}
export function AccountRows({rows,unavailable=false}:{rows:MeterRow[];unavailable?:boolean}) {
 return <>{rows.map(row=><div className="lg-acct" key={row.account_id}>
  <span className="lg-acct-n">{accountEmail(row)}{row.note&&<small className="inbox-acct-note">{row.note}</small>}</span>
  {row.no_reading?<span className="lg-acct-v is-missing">No reading yet</span>:<span className="lg-acct-v">{row.credits} HF</span>}
  <span className="lg-acct-s">{row.no_reading?'Nothing reported or typed for this account yet':[row.reporter,row.age,row.plan&&planWords(row.plan)].filter(Boolean).join(' · ')}</span>
  <span className="lg-acct-r">{balanceStatus(row,unavailable)}</span>
  <span className="lg-acct-s">{row.reading?.source==='typed'?'Entered: ':'Checked: '}<time dateTime={row.reading?.observed_at}>{checkedAt(row)}</time> · Owner-set {resetWords(row)}</span>
  {sheetFlags(row).map(flag=><span className="lg-acct-f" key={flag.text}><Glyph name={flag.glyph}/>{flag.text}</span>)}
 </div>)}</>;
}
type SheetProps={rows:MeterRow[];target:string|null;online:boolean;onClose:()=>void;onSaved:(readings:Reading[],serverTime:string|null)=>void;send?:(request:ReadingPost)=>Promise<SheetAnswer>};
export default function AccountsSheet({rows,target,online,onClose,onSaved,send=post}:SheetProps) {
 const sheet=useRef<HTMLDialogElement|null>(null),saving=useRef(false),held=useRef<Held|null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(''),[problem,setProblem]=useState('');
 // One real dialog opened with showModal(): focus stays inside it, Escape closes it, the page behind is inert and held still, and focus goes back to the tile that opened it.
 useEffect(()=>{
  const el=sheet.current;if(!el) return;
  if(!el.open) {try {el.showModal();} catch {el.setAttribute('open','');}}
  const was=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=was;};
 },[]);
 async function save(payload:Record<string,unknown>,success:string):Promise<unknown> {
  if(!target||saving.current) return null;
  saving.current=true;setBusy(true);setNotice('');setProblem('');
  try {
   const out=await sendReading(target,payload,held,send);
   if(!out.saved) {setProblem(out.problem);return null;}
   onSaved(out.readings,out.server_time);setNotice(success);return out.json;
  } finally {saving.current=false;setBusy(false);}
 }
 // Closing goes through the dialog itself, so the browser hands focus back to the tile that opened it.
 const shut=()=>{const el=sheet.current;if(el?.open) el.close();else onClose();};
 const why=!online?'Offline. A balance can be typed when this page is back online.':!target?'Every commercial is closed, so there is nowhere to record a balance yet. Open one for evidence intake first.':'';
 return <dialog ref={sheet} className="lg-sheet lg-glass lg-glass--sheet inbox-accounts" aria-label="Higgsfield accounts" onClose={onClose} onClick={event=>{if(event.target===event.currentTarget) shut();}}>
  <div className="lg-sheet-head"><h2 className="lg-sheet-title">Higgsfield accounts</h2><button type="button" className="lg-ibtn lg-ibtn--ring" aria-label="Close" onClick={shut}><Glyph name="close" size={20}/></button></div>
  <div className="lg-sheet-body">
   <AccountRows rows={rows} unavailable={!online}/>
   <p className="inbox-sheet-note">Each number is a dated observation from that account. The combined observed total does not pool credits or establish single-account affordability. Missing balances stay unknown. Provider checks that fail are not saved by this reading-only feed; a previous reading remains dated, never refreshed by a failed check.</p>
   {notice&&<div className="lg-banner is-info" role="status"><Glyph name="check"/><span>{notice}</span></div>}
   {problem&&<div className="lg-banner" role="alert"><Glyph name="caution"/><span>{problem}</span></div>}
   <AccountReadingForm blocked={!!why||busy} send={save}/>
   {why&&<p className="inbox-sheet-note is-care" role="status">{why}</p>}
   <p className="inbox-sheet-note">A reading reserves nothing and authorizes no spend.</p>
  </div>
 </dialog>;
}
