'use client';
import {plainText} from '../../lib/production-line/gate';
import {setAside,relayedStanding} from '../../lib/production-line/model';
import {Glyph,Refusal} from './stage-rail';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';

// REOPEN ON HIS WORD. He asked for a change in a session's own chat, and that session sent the file on screen back in his words. The card says exactly that:
// it was relayed from chat by the session of this commercial, with the words the session quoted and when he said them, and it is never drawn as his own tap.
// One button undoes it, and the step then reads as it did before. Nothing here approves anything and nothing is drawn in the colour of an approval.
// undoable: it is the newest decision that stands on the version, which is when the Site takes his Undo. decided: he had decided on this version himself
// before or since, so undoing leaves a decision of his standing; without one the file waits on him again.
export type RelayedHere={id:string;words:string;said_at:string|null;undoable:boolean;decided:boolean};
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{};
// The relayed decision a version reads sent back on, judged criterion by criterion with the rule's own test (relayedStanding): every criterion that stands
// sent back was sent back by a session. Read field by field. Once he has sent that version back himself on any criterion, approved all of it, or undone the
// reopen, there is none. When he has approved only some of the criteria since, the rest is still held by the relayed decision and the card stays.
export function relayedOn(line:unknown,versionId:string|undefined):RelayedHere|null{
 const decisions=obj(line).decisions;if(!versionId||!Array.isArray(decisions))return null;
 const stand=decisions.map(obj).filter(d=>d.version_id===versionId&&!setAside(d)),last=obj(relayedStanding(stand)),relayed=obj(last.relayed);
 if(!last.relayed||last.decision!=='changes_requested'||typeof last.id!=='string'||!last.id||last.id.length>200)return null;
 return {id:last.id,words:typeof last.note==='string'?plainText(last.note,500).trim():'',said_at:typeof relayed.said_at==='string'&&Number.isFinite(Date.parse(relayed.said_at))?relayed.said_at:null,undoable:stand.at(-1)===relayedStanding(stand),decided:stand.some(d=>!d.relayed)};
}
export const undoRequest=(decisionId:string):Record<string,unknown>=>({action:'undo_reopen',decision_id:decisionId});
export const UNDONE='Undone. Your earlier decision stands.';
// What the page answers after the tap, which has to be true of the step: where he had decided on that version his decision stands again, and a file he had
// not decided on waits on him again.
export const undoneWords=(relayed:Pick<RelayedHere,'decided'>,number:number)=>relayed.decided?UNDONE:'Undone. v'+number+' waits on you again.';
// Said in place of the button once he has decided on part of the version himself: the Site takes an undo only while the relayed decision is the newest on it.
export const NO_UNDO='You have decided on part of this version yourself since, so Undo is no longer offered. Approve the rest, or request changes yourself.';
export const relayedTitle=(commercial:string)=>'Sent back on your word in chat · relayed by the '+(plainText(commercial,120).trim()||'commercial’s')+' session';
// What History calls it, on the review page and in the records kept while review is closed.
export const RELAYED_KIND='Changes requested · relayed from chat';
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
// when: the time he said it, in words the page already uses for a time. blocked: a save is still unconfirmed, or the page is offline. what: the step, for
// the spoken name of the button. undone: what the page answers after the tap.
// A card title that names who relayed it reads as a short headline with the relay on a quiet line under it. The words and their order are unchanged:
// the separator stays in the text for a screen reader and a copy, and only the eye sees two lines.
export function TwoLineTitle({title}:{title:string}){
 const at=title.indexOf(' · relayed by ');if(at<0)return <>{title}</>;
 return <><span className="lg-card-h">{title.slice(0,at)}</span><span className="lg-sr"> · </span><span className="lg-card-by">{title.slice(at+3)}</span></>;
}
export function RelayedCard({relayed,commercial,when,blocked,send,refused,what,undone}:{relayed:RelayedHere;commercial:string;when:string;blocked:boolean;send:Send;refused?:Refused|null;what?:string;undone?:string}){
 return <><figure className="lg-card lg-quote lg-rv-relayed" aria-label="Sent back on your word in chat"><figcaption className="lg-card-k"><Glyph name="note"/><TwoLineTitle title={relayedTitle(commercial)}/></figcaption>
  {relayed.words?<blockquote>“{relayed.words}”</blockquote>:<p className="lg-rv-saidplain">No words on record.</p>}
  <p className="lg-quote-n">{[when?'You said it '+when:'','The session quoted you. You did not tap anything here.'].filter(Boolean).join(' · ')}</p>
  {relayed.undoable?<div className="lg-rv-relayedrow"><button type="button" className="lg-btn lg-btn--sm" disabled={blocked} aria-label={'Undo '+(what?'the reopen of '+what:'this reopen')} onClick={()=>{void send(undoRequest(relayed.id),undone||UNDONE);}}><span className="lg-btn-t"><span>Undo</span></span></button><span className="lg-quote-n">Undo puts this step back as it was.</span></div>:<p className="lg-quote-n">{NO_UNDO}</p>}
 </figure><Refusal said={refusedAt(refused,'undo_reopen',relayed.id)}/></>;
}
