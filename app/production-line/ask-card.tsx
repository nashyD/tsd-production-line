'use client';
import {useState} from 'react';
import {obj,list,said,Glyph,Refusal} from './shot-card';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';

// A QUESTION FROM A SESSION. A session that needs a ruling from him puts one question on his screen with two or three plain choices, and one tap answers
// it. An answer is his word on that one question. It approves no file, opens no step, moves no stage, mark, hold or cap, and gives a session no leave to spend
// that the gate does not already give. Everything the session wrote is drawn as plain text. Nothing in this file saves by itself.
export type AskChoice={key:string;label:string;note:string};
export type Ask={ask_id:string;step:string|null;question:string;choices:AskChoice[];recommended:string|null;session:string;created_at:string;answer:{key:string;label:string;at:string}|null;dismissed_at:string|null};
const KEYS=['a','b','c'],stamp=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:'';
// The asks of a snapshot, read field by field. One that cannot be read whole is passed over: a question with a choice missing is never offered for a tap.
export function readAsks(raw:unknown):Ask[]{
 return list(raw).flatMap((item):Ask[]=>{
  const a=obj(item),id=typeof a.ask_id==='string'&&a.ask_id.length>0&&a.ask_id.length<=160?a.ask_id:'',question=said(a.question,300),given=list(a.choices);
  const choices=given.map((c,i)=>({key:obj(c).key===KEYS[i]?KEYS[i]:'',label:said(obj(c).label,80),note:said(obj(c).note,120)}));
  if(!id||!question||choices.length<2||choices.length>3||choices.some(c=>!c.key||!c.label))return [];
  const answer=a.answer&&typeof a.answer==='object'?obj(a.answer):null,key=answer&&typeof answer.key==='string'?answer.key:'',picked=choices.find(c=>c.key===key);
  return [{ask_id:id,step:typeof a.step==='string'&&a.step.length<=120?a.step:null,question,choices,recommended:typeof a.recommended==='string'&&choices.some(c=>c.key===a.recommended)?a.recommended:null,session:said(a.session,60),created_at:stamp(a.created_at),
   // An answer is shown only when it is one of the choices that were offered. The label is the choice's own.
   answer:answer?(picked?{key,label:picked.label,at:stamp(answer.at)}:{key:'',label:said(answer.label,80)||'an answer that cannot be read',at:stamp(answer.at)}):null,dismissed_at:stamp(a.dismissed_at)||null}];
 }).slice(0,40);
}
export const askOpen=(ask:Pick<Ask,'answer'|'dismissed_at'>)=>!ask.answer&&!ask.dismissed_at;
export const openAsks=(asks:readonly Ask[])=>asks.filter(askOpen);
// The step an ask is shown on: the step it names, or the first step when it names none or names one the plan no longer has.
export const askStep=(ask:Pick<Ask,'step'>,steps:readonly {id:string}[]):string=>ask.step&&steps.some(s=>s.id===ask.step)?ask.step:steps[0]?.id||'';
// A settled ask stays on its step while that is news: for ten minutes, and an answer for as long as nothing shows the session has read it.
export const ASK_NEWS_MS=600000;
export function asksAt(asks:readonly Ask[],stepId:string|undefined,steps:readonly {id:string}[],now:number,read:(ask:Ask)=>boolean=()=>false):Ask[]{
 if(!stepId)return [];const fresh=(at:string)=>{const t=Date.parse(at);return Number.isFinite(t)&&Number.isFinite(now)&&now-t<=ASK_NEWS_MS;};
 return asks.filter(a=>askStep(a,steps)===stepId&&(askOpen(a)||(a.answer?fresh(a.answer.at)||!read(a):fresh(a.dismissed_at||''))));
}
export const answerRequest=(ask:Pick<Ask,'ask_id'>,key:string):Record<string,unknown>=>({action:'answer_ask',ask_id:ask.ask_id,choice:key});
export const dismissRequest=(ask:Pick<Ask,'ask_id'>):Record<string,unknown>=>({action:'dismiss_ask',ask_id:ask.ask_id});
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
// delivery: where his answer has got to, as one ready line, in the words a decision gets. care: nothing is carrying it to the session.
type AskProps={ask:Ask;blocked:boolean;send:Send;refused?:Refused|null;delivery?:{text:string;care:boolean}|null;where?:string};
export default function AskCard({ask,blocked,send,refused,delivery,where}:AskProps){
 const [sent,setSent]=useState(''),who=ask.session||'A producing session';
 if(ask.dismissed_at)return <section className="lg-card lg-rv-ask is-settled" aria-label="A question from the session"><p className="lg-card-k">{who} asked</p><p className="lg-rv-askq">{ask.question}</p><p className="lg-rv-askdone" role="status">You dismissed this question. No answer was given.</p></section>;
 if(ask.answer)return <section className="lg-card lg-rv-ask is-settled" aria-label="A question from the session"><p className="lg-card-k">{who} asked</p><p className="lg-rv-askq">{ask.question}</p>
  <p className="lg-rv-askdone" role="status"><Glyph name="check"/><span><b>You answered: {ask.answer.label}</b></span></p>{delivery&&<p className={'lg-rv-askline'+(delivery.care?' is-care':'')}>{delivery.text}</p>}</section>;
 const tap=(key:string,label:string)=>{if(blocked||sent)return;setSent(key);void send(answerRequest(ask,key),'You answered: '+label).finally(()=>setSent(''));};
 return <section className="lg-card lg-rv-ask" aria-label="A question from the session"><p className="lg-card-k"><Glyph name="note"/>{who} asks{where?' · '+where:''}</p><p className="lg-rv-askq">{ask.question}</p>
  <div className="lg-rv-askchoices" role="group" aria-label="One tap answers">{ask.choices.map(c=><button type="button" key={c.key} className={'lg-btn lg-rv-askchoice'+(ask.recommended===c.key?' is-recommended':'')} disabled={blocked||!!sent} aria-label={c.label+(c.note?'. '+c.note:'')+(ask.recommended===c.key?'. The session recommends this':'')} onClick={()=>tap(c.key,c.label)}>
   <span className="lg-btn-t"><span>{sent===c.key?'Sending…':c.label}</span>{(c.note||ask.recommended===c.key)&&<span className="lg-btn-2">{[ask.recommended===c.key?'the session recommends':'',c.note].filter(Boolean).join(' · ')}</span>}</span></button>)}</div>
  <Refusal said={refusedAt(refused,['answer_ask','dismiss_ask'],ask.ask_id)}/>
  <p className="lg-rv-askfoot"><span>An answer approves nothing and opens no step.</span><button type="button" className="lg-link" disabled={blocked||!!sent} onClick={()=>{if(blocked||sent)return;setSent('dismiss');void send(dismissRequest(ask),'Question dismissed. No answer was given.').finally(()=>setSent(''));}}>Dismiss</button></p></section>;
}
