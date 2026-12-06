'use client';
import {useState} from 'react';
import './panels.css';
import {Refusal} from './stage-rail';
import {plainText} from '../../lib/production-line/gate';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';

// THE LESSONS PANEL, in Tools. A lesson is a standing rule in the owner's own words. Each one is kept, shortened, narrowed, widened or retired by his own
// tap here, and by nothing else: this file builds the request and the page sends it in his name. A lesson approves nothing and refuses nothing. It reaches
// a commercial's session only where "Send my lessons to this session" is on for that commercial. His words are drawn as plain text and are never cut.
export type Lesson={id:string;n:number;words:string;rule:string|null;scope:string;family:string;from:string|null;created_at:string|null;revised_at:string|null;retired_at:string|null};
export const LESSON_ROOM={all:16,per_commercial:8,words:600,rule:140} as const;
type Obj=Record<string,unknown>;
const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{},time=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v))?v:null;
const FAMILIES=['picture','sound','words','any'],oneLine=(v:string)=>v.replace(/\s*[\r\n\t]+\s*/g,' ').trim();
// The folded list the snapshot carries, read field by field. One that cannot be read is passed over, and so is one kept for another commercial alone.
export function readLessons(raw:unknown,projectId:string):Lesson[]{
 return (Array.isArray(raw)?raw:[]).flatMap((item):Lesson[]=>{
  const l=obj(item),words=typeof l.words==='string'?plainText(l.words,LESSON_ROOM.words).trim():'',rule=typeof l.rule==='string'?plainText(l.rule,LESSON_ROOM.rule).trim():'';
  if(typeof l.id!=='string'||!l.id||l.id.length>120||typeof l.n!=='number'||!Number.isSafeInteger(l.n)||l.n<1||!words||typeof l.scope!=='string'||!(l.scope==='all'||l.scope===projectId))return [];
  return [{id:l.id,n:l.n,words,rule:rule||null,scope:l.scope,family:FAMILIES.includes(String(l.family))?String(l.family):'any',from:typeof l.from==='string'&&l.from?plainText(l.from,200).trim():null,created_at:time(l.created_at),revised_at:time(l.revised_at),retired_at:time(l.retired_at)}];
 }).sort((a,b)=>a.n-b.n).slice(0,400);
}
// Where a lesson came from, in a few words. The record ends with the one thing it was kept from, named by its id, which is of no use to a reader.
export const fromWords=(from:string|null):string=>{if(!from)return 'Typed here';const cut=from.lastIndexOf(' · '),tail=cut<0?from:from.slice(cut+3),said=/^[a-z_]{1,24}:\S{1,160}$/.test(tail)?(cut<0?'':from.slice(0,cut)):from;return said||'One of your notes';};
const FAMILY:Record<string,string>={picture:'Pictures',sound:'Sound',words:'The script',any:'Every step'};
// THE REQUESTS. Each is one action of his, built field by field. Null while there is nothing to send.
export function addRequest(words:string,scope:'all'|'this',family:string):Record<string,unknown>|null{
 const said=oneLine(words);if(!said||said.length>LESSON_ROOM.words)return null;
 return {action:'add_lesson',words:said,scope,...(FAMILIES.includes(family)&&family!=='any'?{family}:{})};
}
export function shortenRequest(lesson:Pick<Lesson,'id'|'rule'>,rule:string):Record<string,unknown>|null{
 const said=oneLine(rule);if(said.length>LESSON_ROOM.rule||said===(lesson.rule||''))return null;
 return {action:'revise_lesson',lesson_id:lesson.id,rule:said};
}
export const scopeRequest=(lesson:Pick<Lesson,'id'|'scope'>):Record<string,unknown>=>({action:'revise_lesson',lesson_id:lesson.id,scope:lesson.scope==='all'?'this':'all'});
export const retireRequest=(lesson:Pick<Lesson,'id'>):Record<string,unknown>=>({action:'retire_lesson',lesson_id:lesson.id});
// How much room is left, which is what the Site holds a new lesson to: sixteen for every commercial and eight more for this one alone.
export function lessonRoom(lessons:readonly Lesson[]):{all:number;here:number;words:string}{
 const active=lessons.filter(l=>!l.retired_at),all=active.filter(l=>l.scope==='all').length,here=active.length-all;
 return {all,here,words:all+' of '+LESSON_ROOM.all+' for every commercial · '+here+' of '+LESSON_ROOM.per_commercial+' for this commercial alone'};
}
// WHAT THE PANEL HOLDS, as plain values, and what each tap does to it. open: the lesson whose shorter line is being typed. asked: the lesson whose Retire
// was tapped once. last: the thing the last request was about, so a refusal is said beside it. The panel is drawn from these alone.
export type LessonsState={open:string;rule:string;asked:string;last:string;words:string;here:boolean;family:string};
export const LESSONS_START:LessonsState={open:'',rule:'',asked:'',last:'',words:'',here:false,family:'any'};
export type LessonsTap={kind:'shorten'|'save_rule'|'scope'|'retire';id:string}|{kind:'cancel'|'keep'|'add'}|{kind:'rule'|'words'|'family';value:string}|{kind:'here';value:boolean};
// One request and the words for when it is saved. done is what the panel holds once the Site has taken it.
export type LessonsSend={payload:Record<string,unknown>;success:string;done:Partial<LessonsState>};
// One tap. Retiring takes two: the first only asks, and the second, on the same lesson, is the request. Nothing is sent for a tap that has nothing to send.
export function lessonsTap(state:LessonsState,tap:LessonsTap,lessons:readonly Lesson[]):{state:LessonsState;send?:LessonsSend}{
 const lesson='id' in tap?lessons.find(l=>l.id===tap.id&&!l.retired_at):undefined,sent=(about:string,payload:Record<string,unknown>|null,success:string,done:Partial<LessonsState>)=>payload?{state:{...state,last:about},send:{payload,success,done}}:{state};
 if(tap.kind==='rule')return {state:{...state,rule:tap.value}};
 if(tap.kind==='words')return {state:{...state,words:tap.value}};
 if(tap.kind==='family')return {state:{...state,family:tap.value}};
 if(tap.kind==='here')return {state:{...state,here:tap.value}};
 if(tap.kind==='cancel')return {state:{...state,open:'',rule:''}};
 if(tap.kind==='keep')return {state:{...state,asked:''}};
 if(tap.kind==='add'){
  const room=lessonRoom(lessons),full=state.here?room.here>=LESSON_ROOM.per_commercial:room.all>=LESSON_ROOM.all;
  return full?{state}:sent('add',addRequest(state.words,state.here?'this':'all',state.family),'Lesson kept'+(state.here?' for this commercial only.':' for every commercial.'),{words:''});
 }
 if(!lesson)return {state};
 if(tap.kind==='shorten')return {state:{...state,open:lesson.id,rule:lesson.rule||'',asked:''}};
 if(tap.kind==='save_rule')return state.open===lesson.id?sent(lesson.id,shortenRequest(lesson,state.rule),oneLine(state.rule)?'Lesson '+lesson.n+' is sent as your shorter line.':'Lesson '+lesson.n+' is sent in your full words again.',{open:'',rule:''}):{state};
 if(tap.kind==='scope')return sent(lesson.id,scopeRequest(lesson),lesson.scope==='all'?'Lesson '+lesson.n+' is now for this commercial only.':'Lesson '+lesson.n+' is now for every commercial.',{});
 return state.asked===lesson.id?sent(lesson.id,retireRequest(lesson),'Lesson '+lesson.n+' retired. Sessions are no longer asked to answer it.',{asked:''}):{state:{...state,asked:lesson.id,open:'',rule:''}};
}
type ScreenProps={lessons:readonly Lesson[];state:LessonsState;held:boolean;blocked:boolean;refused:string;tap:(tap:LessonsTap)=>void};
export function LessonsScreen({lessons,state,held,blocked,refused,tap}:ScreenProps){
 const active=lessons.filter(l=>!l.retired_at),retired=lessons.filter(l=>l.retired_at),room=lessonRoom(lessons),adding=addRequest(state.words,state.here?'this':'all',state.family),full=state.here?room.here>=LESSON_ROOM.per_commercial:room.all>=LESSON_ROOM.all;
 return <section className="lg-pn lg-pn-lessons" aria-label="Lessons">
  <p className="lg-rv-quiet">Standing rules in your words. A session answers each one on every file. A lesson approves nothing.</p>
  <p className="lg-rv-quiet">A lesson reaches a commercial’s session only where “Send my lessons to this session” is on in its standing rules.</p>
  {active.length>0?<ul className="lg-pn-list" aria-label="Lessons in force">{active.map(l=>{
   const shorter=shortenRequest(l,state.rule),everywhere=l.scope==='all';
   return <li key={l.id} className="lg-pn-lesson">
    <span className="lg-pn-n lg-num" aria-label={'Lesson '+l.n}>{l.n}</span>
    <div className="lg-pn-body">
     <p className="lg-pn-words">{l.words}</p>
     {l.rule&&<p className="lg-pn-rule"><span className="lg-pn-k">Sent to sessions as</span> {l.rule}</p>}
     <p className="lg-pn-meta">{[everywhere?'Every commercial':'This commercial only',FAMILY[l.family]||FAMILY.any,fromWords(l.from)].join(' · ')}</p>
     {state.open===l.id&&<form className="lg-pn-shorten" aria-label={'Shorten lesson '+l.n} onSubmit={e=>{e.preventDefault();tap({kind:'save_rule',id:l.id});}}>
      <label>A shorter line in your own words, for sessions<input name="rule" aria-label={'Shorter line for lesson '+l.n} value={state.rule} maxLength={LESSON_ROOM.rule} autoComplete="off" placeholder="Camera on her left side, always" onChange={e=>tap({kind:'rule',value:e.currentTarget.value})}/></label>
      <p className="lg-pn-actions"><button type="submit" className="lg-btn lg-btn--sm" disabled={held||!shorter}><span className="lg-btn-t"><span>{state.rule.trim()||!l.rule?'Save the shorter line':'Send my full words again'}</span></span></button><button type="button" className="lg-link" onClick={()=>tap({kind:'cancel'})}>Cancel</button><span className="lg-rv-quiet lg-num">{state.rule.length} of {LESSON_ROOM.rule}</span></p>
     </form>}
     {state.asked===l.id&&<p className="lg-rv-care" role="status">Retire lesson {l.n}? Sessions are no longer asked to answer it. It stays on record and its number is not used again.</p>}
     <p className="lg-pn-actions">
      {state.open!==l.id&&<button type="button" className="lg-btn lg-btn--sm" disabled={held} onClick={()=>tap({kind:'shorten',id:l.id})}><span className="lg-btn-t"><span>Shorten</span></span></button>}
      <button type="button" className="lg-btn lg-btn--sm" disabled={held} aria-label={everywhere?'Keep lesson '+l.n+' for this commercial only':'Keep lesson '+l.n+' for every commercial'} onClick={()=>tap({kind:'scope',id:l.id})}><span className="lg-btn-t"><span>{everywhere?'This commercial only':'Every commercial'}</span></span></button>
      {state.asked===l.id?<><button type="button" className="lg-btn lg-btn--sm" disabled={held} onClick={()=>tap({kind:'retire',id:l.id})}><span className="lg-btn-t"><span>Retire lesson {l.n}</span></span></button><button type="button" className="lg-link" onClick={()=>tap({kind:'keep'})}>Keep it</button></>
       :<button type="button" className="lg-btn lg-btn--sm" disabled={held} aria-label={'Retire lesson '+l.n+', asked once more first'} onClick={()=>tap({kind:'retire',id:l.id})}><span className="lg-btn-t"><span>Retire</span></span></button>}
     </p>
     {state.last===l.id&&<Refusal said={refused}/>}
    </div>
   </li>;})}</ul>:<p className="lg-empty">No lesson is in force yet. Keep one from a note with “Make this a lesson”, or add one below.</p>}
  <p className="lg-rv-quiet lg-num">{room.words}</p>
  <form className="lg-card lg-pn-add" aria-label="Add a lesson" onSubmit={e=>{e.preventDefault();tap({kind:'add'});}}>
   <p className="lg-card-k">Add a lesson</p>
   <label>In your own words<textarea name="words" aria-label="A lesson in your own words" rows={3} value={state.words} maxLength={LESSON_ROOM.words} required placeholder="The camera is on her left side in every shot." onChange={e=>tap({kind:'words',value:e.currentTarget.value})}/></label>
   <div className="lg-pn-addrow">
    <label className="lg-pn-tick"><input type="checkbox" name="here" checked={state.here} onChange={e=>tap({kind:'here',value:e.currentTarget.checked})}/><span>This commercial only</span></label>
    <label>Applies to<select name="family" aria-label="What the lesson applies to" value={state.family} onChange={e=>tap({kind:'family',value:e.currentTarget.value})}>{FAMILIES.slice().reverse().map(value=><option key={value} value={value}>{FAMILY[value]}</option>)}</select></label>
   </div>
   <p className="lg-rv-quiet">{state.here?'Kept as a lesson for this commercial only.':'Kept as a lesson for every commercial.'}{full?' That list is full. Retire one first.':''}</p>
   {state.last==='add'&&<Refusal said={refused}/>}
   <button type="submit" className="lg-btn lg-btn--sm" disabled={held||!adding||full}><span className="lg-btn-t"><span>{blocked?'Check your last save first':'Add a lesson'}</span></span></button>
  </form>
  {retired.length>0&&<details className="lg-pn-retired"><summary>Retired · {retired.length}</summary><ul className="lg-pn-list">{retired.map(l=><li key={l.id} className="lg-pn-lesson is-retired"><span className="lg-pn-n lg-num">{l.n}</span><div className="lg-pn-body"><p className="lg-pn-words">{l.words}</p>{l.rule&&<p className="lg-pn-rule"><span className="lg-pn-k">Was sent as</span> {l.rule}</p>}</div></li>)}</ul></details>}
 </section>;
}
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
// sending: a save of the page's is in flight, so nothing more is sent from here until it has its answer.
type PanelProps={lessons:unknown;projectId:string;sending?:boolean;blocked:boolean;send:Send;refused?:Refused|null};
export default function LessonsPanel({lessons,projectId,sending=false,blocked,send,refused}:PanelProps){
 const all=readLessons(lessons,projectId),held=blocked||sending,[state,setState]=useState<LessonsState>(LESSONS_START);
 const tap=(one:LessonsTap)=>{
  const out=lessonsTap(state,one,all),going=held?undefined:out.send;
  // A tap that would send while a save is in flight changes nothing: the first tap of a retire is not counted as asked and answered in one breath.
  if(out.send&&!going)return;
  setState(out.state);
  if(going)void send(going.payload,going.success).then(saved=>{if(saved)setState(was=>({...was,...going.done}));});
 };
 return <LessonsScreen lessons={all} state={state} held={held} blocked={blocked} refused={refusedAt(refused,['add_lesson','revise_lesson','retire_lesson'])} tap={tap}/>;
}
