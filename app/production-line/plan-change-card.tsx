'use client';
import {plainText} from '../../lib/production-line/gate';
import {changeLines,setAsideWords,undoPlanRequest,planTitle,PLAN_UNDONE,type PlanChange} from '../../lib/production-line/plan-change';
export {freshPlanChange,PLAN_KIND} from '../../lib/production-line/plan-change';
import {Glyph,Refusal} from './stage-rail';
import {TwoLineTitle} from './relayed-card';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';

// THE SHOT LIST ON HIS WORD. He asked in a session's own chat to add, remove or rename shots, and that session changed the shot list
// in his words. The card says exactly that: relayed from chat by the session of this commercial, the words it quoted and when he said them, what changed,
// what it set aside and what waits on him again. It is never drawn as his own tap, nothing here approves anything, and one button puts the list back.
const said=(text:unknown,max=200)=>typeof text==='string'?plainText(text,max).trim():'';
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
export function PlanChangeCard({change,commercial,when,blocked,send,refused,onDismiss}:{change:PlanChange;commercial:string;when:string;blocked:boolean;send:Send;refused?:Refused|null;onDismiss?:()=>void}){
 const words=said(change.his_words,500),aside=setAsideWords(change),waits=(change.waits_again||[]).map(t=>said(t,120)).filter(Boolean);
 return <><figure className="lg-card lg-quote lg-rv-relayed" aria-label="Shot list changed on your word in chat"><figcaption className="lg-card-k"><Glyph name="note"/><TwoLineTitle title={planTitle(commercial)}/></figcaption>
  {words?<blockquote>“{words}”</blockquote>:<p className="lg-rv-saidplain">No words on record.</p>}
  <ul className="lg-rv-planlines">{changeLines(change).map(line=><li key={line}>{line}</li>)}{aside&&<li>{aside}</li>}<li>{waits.length?'Waits on you again: '+waits.join(', ')+'.':'Nothing approved reopens.'} No credits spent.</li></ul>
  <p className="lg-quote-n">{[when?'You said it '+when:'','The session quoted you. You did not tap anything here.'].filter(Boolean).join(' · ')}</p>
  <div className="lg-rv-relayedrow"><button type="button" className="lg-btn lg-btn--sm" disabled={blocked} aria-label="Undo this shot-list change" onClick={()=>{void send(undoPlanRequest(change.id),PLAN_UNDONE);}}><span className="lg-btn-t"><span>Undo</span></span></button>{onDismiss&&<button type="button" className="lg-btn lg-btn--quiet lg-btn--sm" onClick={onDismiss}><span className="lg-btn-t"><span>OK</span></span></button>}<span className="lg-quote-n">Undo puts the shot list back as it was.</span></div>
 </figure><Refusal said={refusedAt(refused,'undo_plan',change.id)}/></>;
}
