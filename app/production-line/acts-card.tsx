'use client';
import {useState} from 'react';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';
import {Glyph,Refusal} from './stage-rail';
import {TwoLineTitle} from './relayed-card';
import {actsTitle,undoActRequest,noUndoWords,ACT_UNDONE,type ActShown} from './acts-shown';
export {actsShown} from './acts-shown';

// DONE ON YOUR WORD. The producer should not have to open the production line to change settings or menus.
// Every act a session did on his words in its own chat is listed here, newest first: what it did, his words as
// the session quoted them, and when he said them. It is never drawn as his own tap. One button puts an act back where the act can be put back, for 72 hours,
// and the line then reads as it did before. Nothing here approves anything and nothing is drawn in the colour of an approval.
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
// when: a time in words the page already uses. Three are shown, and the rest open under them.
export function ActsCard({acts,commercial,when,blocked,send,refused}:{acts:ActShown[];commercial:string;when:(iso:string)=>string;blocked:boolean;send:Send;refused?:Refused|null}){
 const [all,setAll]=useState(false);
 if(!acts.length)return null;
 const shown=all?acts:acts.slice(0,3);
 return <section className="lg-card lg-quote lg-rv-relayed lg-acts" aria-label="Done on your word in chat"><p className="lg-card-k"><Glyph name="note"/><TwoLineTitle title={actsTitle(commercial)}/></p>
  <ul className="lg-acts-list">{shown.map(a=><li key={a.request_id} className={a.undone_at?'is-undone':undefined}>
   <p className="lg-acts-what">{a.summary}{a.undone_at?' · undone'+(when(a.undone_at)?' '+when(a.undone_at):''):''}</p>
   {a.words?<blockquote>“{a.words}”</blockquote>:<p className="lg-rv-saidplain">No words on record.</p>}
   <p className="lg-quote-n">{[a.said_at&&when(a.said_at)?'You said it '+when(a.said_at):'','The session did it. You did not tap anything here.'].filter(Boolean).join(' · ')}</p>
   {a.undo==='yes'?<div className="lg-rv-relayedrow"><button type="button" className="lg-btn lg-btn--sm" disabled={blocked} aria-label={'Undo: '+a.summary} onClick={()=>{void send(undoActRequest(a.request_id),ACT_UNDONE);}}><span className="lg-btn-t"><span>Undo</span></span></button><span className="lg-quote-n">Undo puts it back as it was.</span></div>:a.undo==='done'?null:<p className="lg-quote-n">{noUndoWords(a)}</p>}
   <Refusal said={refusedAt(refused,'undo_act',a.request_id)}/>
  </li>)}</ul>
  {acts.length>3&&<button type="button" className="lg-btn lg-btn--sm lg-btn--quiet" onClick={()=>setAll(!all)}><span className="lg-btn-t"><span>{all?'Show the newest three':'Show all '+acts.length}</span></span></button>}
 </section>;
}
