'use client';
// A real photo beside the file is the commercial's own private source file, read from this Site's own file route.
/* eslint-disable @next/next/no-img-element */
import {Fragment,useEffect,useRef,useState,type ReactNode} from 'react';
import {familiesFor,gateLessons,lessonChecks as checksFromRules} from '../../lib/production-line/lessons';
import {likenessWords as likenessFromRules,guardRecordWords as guardFromRules,photosOf as photosFromRules} from '../../lib/production-line/review-view';
import type {Role} from '../../lib/production-line/model';
import {refusedAt,type Refused} from '../../lib/production-line/pending-save';
import {obj,list,own,said,readAnswers,amountWords,Glyph,Refusal,type LessonAnswers,type RulesView} from './shot-card';
// The files that build on this one take these from here, so each has one way in.
export {obj,list,own,amountWords,Glyph};
export type {RulesView};

// BESIDE THE FILE. The person's real photos, his lessons with what the session says of each, the likeness panel as the session reports it and the spend
// guard's record. Each part is drawn only when it has something to show. On a desk they are cards in the column beside the file; on a phone they are chips
// that open a half sheet. Everything a session wrote is plain text and is said to be the session's word. Nothing here ticks, presets or decides anything.
//
// Shared Rules readers own the comparisons; these adapters provide screen labels.
type Obj=Record<string,unknown>;
const whole=(v:unknown,min:number,max:number):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max?v:null;

// HIS LESSONS. The snapshot of the real workspace carries the list. Null when it carries none at all, which is a Site from before lessons.
export type Lesson={id:string;n:number;words:string;rule:string;scope:string;family:string;from:unknown;created_at:string;revised_at:string|null;retired:boolean};
export function readLessons(raw:unknown):Lesson[]|null{
 if(!Array.isArray(raw))return null;
 return raw.flatMap((item):Lesson[]=>{const l=obj(item),n=whole(l.n,1,9999),words=said(l.words,600);
  return typeof l.id==='string'&&l.id&&l.id.length<=160&&n&&words?[{id:l.id,n,words,rule:said(l.rule,140),scope:typeof l.scope==='string'?l.scope:'all',family:typeof l.family==='string'?l.family:'any',from:l.from,created_at:typeof l.created_at==='string'?l.created_at:'',revised_at:typeof l.revised_at==='string'?l.revised_at:null,retired:typeof l.retired_at==='string'&&!!l.retired_at}]:[];}).slice(0,200);
}
// What a session is sent: his shorter rule line when he wrote one, and his words as typed otherwise.
export const lessonText=(lesson:Pick<Lesson,'words'|'rule'>)=>lesson.rule||lesson.words;
export const scopeWords=(lesson:Pick<Lesson,'scope'>)=>lesson.scope==='all'?'every commercial':'this commercial only';
// Which lessons a card or a file answers: a picture answers picture lessons, a clip and the full cut also sound, voice and music sound, the script words.
const families=(where:string)=>familiesFor(where as Role|'card');
export const lessonsFor=(lessons:readonly Lesson[],projectId:string,where:string):Lesson[]=>lessons.filter(l=>!l.retired&&(l.scope==='all'||l.scope===projectId)&&families(where).some(f=>f===l.family)).sort((a,b)=>a.n-b.n);
// Each lesson that applies, with what the session said of it. A lesson it gave no word on is a gap and is drawn as one; a lesson he kept after the card or
// the file was made is said as that and is no gap. on_card: the file says the shot's card already answered it, and that card is not at hand to read.
export type LessonCheck={n:number;text:string;state:'followed'|'not_followed'|'na'|'no_answer'|'added_later'|'on_card';how:string};
export function lessonChecks(lessons:readonly Lesson[],projectId:string,where:string,answers:LessonAnswers|null,cardAnswers:LessonAnswers|null,madeAt:string|null):LessonCheck[]{
 const sent=gateLessons(lessons.map(l=>({...l,retired_at:l.retired?l.created_at:null})),projectId);
 const named=new Set(answers?.card||[]),onCard=cardAnswers?{followed:cardAnswers.followed.filter(a=>named.has(a.n)),not_followed:cardAnswers.not_followed.filter(a=>named.has(a.n)),na:cardAnswers.na.filter(n=>named.has(n))}:null;
 return checksFromRules(sent,families(where),answers,onCard,madeAt).map(check=>({...check,how:check.how||'',state:check.state==='no_answer'&&named.has(check.n)&&!cardAnswers?'on_card':check.state}));
}
const STATE_WORDS:Record<LessonCheck['state'],string>={followed:'Followed',not_followed:'Not followed',na:'Does not apply',no_answer:'No answer',added_later:'Added after this was made',on_card:'Answered on the shot card'};
const count=(checks:readonly LessonCheck[],state:LessonCheck['state'])=>checks.filter(c=>c.state===state).length;
// The answers in one line, and the shorter words of the phone's chip. open: at least one lesson was not followed or has no answer, so the list is drawn.
export function lessonsSummary(checks:readonly LessonCheck[]):{line:string;chip:string;open:boolean;notFollowed:number[]}{
 const f=count(checks,'followed'),na=count(checks,'na'),no=count(checks,'not_followed'),gap=count(checks,'no_answer'),later=count(checks,'added_later'),card=count(checks,'on_card');
 const parts=[no?no+' not followed':'',gap?gap+' no answer':'',f?f+' followed':'',na?na+(na===1?' does not apply':' do not apply'):'',card?card+' answered on the shot card':'',later?later+' added after this was made':''].filter(Boolean);
 return {line:'Lessons · '+parts.join(' · '),chip:'Lessons '+checks.length+(no?' · '+no+' not followed':'')+(gap?' · '+gap+' no answer':''),open:no+gap>0,notFollowed:checks.filter(c=>c.state==='not_followed').map(c=>c.n)};
}
// The one caution line above Approve when the session says a lesson was not followed.
export const notFollowedWords=(numbers:readonly number[]):string=>!numbers.length?'':'The session says lesson'+(numbers.length===1?' ':'s ')+(numbers.length<=2?numbers.join(' and '):numbers.slice(0,-1).join(', ')+' and '+numbers.at(-1))+(numbers.length===1?' was':' were')+' not followed';
const order:LessonCheck['state'][]=['not_followed','no_answer','followed','on_card','na','added_later'];
export function LessonRows({checks}:{checks:readonly LessonCheck[]}){
 const rows=[...checks].sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)||a.n-b.n);
 return <ul className="lg-rv-lessonrows">{rows.map(c=><li key={c.n} className={c.state==='not_followed'||c.state==='no_answer'?'is-care':''}><span className="lg-rv-lessonk"><b>Lesson {c.n}</b> · {STATE_WORDS[c.state]}</span><span className="lg-rv-lessont">{c.text}</span>{c.how&&<span className="lg-rv-lessonhow">The session: {c.how}</span>}</li>)}</ul>;
}
// "Lessons · what the session says". One line while every lesson is followed or does not apply, and the list otherwise, with what was not followed first.
export function LessonsSaid({checks,bare=false}:{checks:readonly LessonCheck[];bare?:boolean}){
 if(!checks.length)return null;const sum=lessonsSummary(checks),body=sum.open?<LessonRows checks={checks}/>:<details className="lg-rv-lessonfold"><summary>{sum.line}</summary><LessonRows checks={checks}/></details>;
 return bare?<span className="lg-rv-lessonsbare">{sum.open&&<span className="lg-rv-lessonsum">{sum.line}</span>}{body}</span>:<section className="lg-card lg-rv-lessons" aria-label="Lessons, what the session says"><p className="lg-card-k">Lessons · what the session says</p>{body}</section>;
}
// Where a lesson came from: one of his notes, one of his requests for changes, or one line of a request on a card. The Site keeps it as one line of words that
// ends in the source's own name, and that ending is what it is found by: "note:" and the note's id, "decision:" and the decision's id, or "card:", the card
// decision's id, "#" and the line's place. A source handed over field by field is read as well.
export type LessonFrom={note_id:string}|{decision_id:string}|{card_decision_id:string;line:number};
export const fromTail=(from:LessonFrom):string=>'note_id' in from?'note:'+from.note_id:'decision_id' in from?'decision:'+from.decision_id:'card:'+from.card_decision_id+'#'+from.line;
export function lessonFrom(lessons:readonly Lesson[],from:LessonFrom):Lesson|null{
 const id='note_id' in from?from.note_id:'decision_id' in from?from.decision_id:from.card_decision_id,key='note_id' in from?'note_id':'decision_id' in from?'decision_id':'card_decision_id',tail=fromTail(from);
 return lessons.find(l=>{if(l.retired)return false;const f=l.from;
  return typeof f==='string'?f===tail||f.endsWith(' '+tail):own(f,key)===id&&(!('line' in from)||own(f,'line')===from.line);})||null;
}
type Send=(payload:Record<string,unknown>,success:string)=>Promise<unknown>;
// "Make this a lesson", on a note he already wrote. One tap keeps the note's own words as a standing lesson: the Site copies them from the note, so nothing is
// typed again. Afterwards the chip names the lesson, and Shorten opens one field for a rule line in his own words.
export function LessonControl({from,lessons,blocked,send,refused}:{from:LessonFrom;lessons:readonly Lesson[];blocked:boolean;send:Send;refused?:Refused|null}){
 const kept=lessonFrom(lessons,from),[open,setOpen]=useState(false),[rule,setRule]=useState(''),about='note_id' in from?from.note_id:'decision_id' in from?from.decision_id:from.card_decision_id;
 if(!kept)return <span className="lg-rv-lessonctl"><button type="button" className="lg-chip lg-rv-makelesson" disabled={blocked} onClick={()=>{void send({action:'add_lesson',from},'');}}>Make this a lesson</button><Refusal said={refusedAt(refused,'add_lesson',about)}/></span>;
 return <span className="lg-rv-lessonctl"><span className="lg-chip lg-rv-lessonchip is-on">Lesson {kept.n} · {scopeWords(kept)}</span>{!open&&<button type="button" className="lg-link" onClick={()=>{setRule(kept.rule);setOpen(true);}}>Shorten</button>}
  {kept.rule&&!open&&<span className="lg-rv-lessonrule">Sent as: {kept.rule}</span>}
  {open&&<form className="lg-rv-shorten" onSubmit={async e=>{e.preventDefault();const line=rule.trim();if(blocked||!line)return;if(await send({action:'revise_lesson',lesson_id:kept.id,rule:line},'Lesson '+kept.n+' is sent in your shorter line. Your note stays as you wrote it.'))setOpen(false);}}>
   <label><span className="lg-sr">Lesson {kept.n} as one rule line, in your own words</span><input value={rule} maxLength={140} autoComplete="off" placeholder="Take 3 in one line, in your own words" onChange={e=>setRule(e.currentTarget.value)}/></label>
   <button type="submit" className="lg-btn lg-btn--sm" disabled={blocked||!rule.trim()}><span className="lg-btn-t"><span>Save line</span></span></button><button type="button" className="lg-btn lg-btn--sm lg-btn--quiet" onClick={()=>setOpen(false)}><span className="lg-btn-t"><span>Cancel</span></span></button></form>}
  <Refusal said={refusedAt(refused,'revise_lesson',kept.id)}/></span>;
}

// WHAT A SESSION CLAIMS BESIDE A FILE, and what the Site itself wrote beside the version. Read field by field from the record kept beside it.
export type Person={name:string;scores:number[];sum:number};
export type Likeness={people:Person[];none:string};
export type Extras={raw:unknown;provider:string;card_sha256:string;likeness:Likeness|null;lessons:LessonAnswers|null;guard:{quote:string|null;prompt_matched:boolean|null}|null;no_guard_record:boolean;beside:''|'held_back'|'alternate';held:{person:string;mean:number|null;min:number|null}|null;option:{set:string;lead:boolean}|null;placed_from:string;job_id:string;charge:unknown;withdrawn:boolean;tier:'draft'|'final'|null};
export function readLikeness(raw:unknown):Likeness|null{
 const l=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Obj:null;if(!l)return null;
 const people=list(l.people).flatMap((item):Person[]=>{const p=obj(item),scores=list(p.scores).flatMap(s=>{const h=whole(s,0,1000);return h===null?[]:[h];});return scores.length===3&&list(p.scores).length===3?[{name:said(p.name,60),scores,sum:scores[0]+scores[1]+scores[2]}]:[];}).slice(0,4);
 const none=said(l.none,160);return people.length||none?{people,none:people.length?'':none}:null;
}
export function extrasOf(line:unknown,versionId:string|undefined):Extras|null{
 const raw=versionId?own(own(line,'candidates'),versionId):undefined;if(!raw||typeof raw!=='object')return null;const r=obj(raw),claims=obj(r.claims),guard=claims.guard&&typeof claims.guard==='object'?obj(claims.guard):null,held=r.held&&typeof r.held==='object'?obj(r.held):null,option=r.option&&typeof r.option==='object'?obj(r.option):null,job=obj(r.job),card=obj(claims.card).sha256,from=obj(r.placed_from).version_id;
 return {raw,provider:typeof job.provider==='string'?job.provider:'',card_sha256:typeof card==='string'?card:'',likeness:readLikeness(claims.likeness),lessons:readAnswers(claims.lessons),guard:guard?{quote:amountWords(guard.quote),prompt_matched:typeof guard.prompt_matched==='boolean'?guard.prompt_matched:null}:null,no_guard_record:r.no_guard_record===true,
  beside:r.beside==='held_back'||r.beside==='alternate'?r.beside:'',held:held?{person:said(held.person,60),mean:whole(held.mean_hundredths,0,1000),min:whole(held.min_hundredths,0,1000)}:null,option:option&&typeof option.set==='string'&&option.set?{set:option.set,lead:option.lead===true}:null,
  placed_from:typeof from==='string'?from:'',job_id:typeof job.job_id==='string'?job.job_id:'',charge:job.charge,withdrawn:typeof r.withdrawn_at==='string'&&!!r.withdrawn_at,tier:r.tier==='draft'||r.tier==='final'?r.tier:null};
}
// A score is a whole number of hundredths. One reviewer's score is printed as given; a mean is cut down to one decimal and never rounded up, so a take
// that missed his gate by a hair never reads as having met it. A gate that is not a whole tenth, such as 7.75, is written with both decimals, and so is
// every mean set against it: cut to one decimal, a take at 7.72 would read as the 7.7 it failed.
export const scoreWords=(hundredths:number)=>(hundredths/100).toFixed(2).replace(/0$/,'');
export const fineGate=(min:number|null|undefined):boolean=>typeof min==='number'&&min%10!==0;
export const cutDown=(hundredths:number,fine=false)=>{const h=Math.floor(hundredths),tenths=Math.floor(h/10);return fine?Math.floor(h/100)+'.'+String(h%100).padStart(2,'0'):Math.floor(tenths/10)+'.'+tenths%10;};
export const meanWords=(sum:number,fine=false)=>cutDown(Math.floor(sum/3),fine);
// A person passes when the three scores add up to at least three times his figure.
export const passes=(person:Pick<Person,'sum'>,min:number)=>person.sum>=3*min;
// The lowest mean among the people in frame, for the figure under an option and beside a version in a list. Null when the session reported no panel.
export const worstMean=(likeness:Likeness|null,fine=false):string|null=>likeness&&likeness.people.length?meanWords(Math.min(...likeness.people.map(p=>p.sum)),fine):null;
// The likeness panel, as the session reports it, with his own figure when the rule is on. care: somebody in frame is under it.
export function likenessWords(likeness:Likeness|null,rules:RulesView):{text:string;care:boolean}|null{
 if(!likeness)return null;
 const min=rules.likeness?.min,rule=typeof min==='number'?{likeness:{min_hundredths:min,tries:rules.likeness?.tries||2,set_at:rules.likeness?.since||'',set_by:''}}:null;
 const out=likenessFromRules({claims:{likeness:likeness.none?{none:likeness.none}:{people:likeness.people}}},rule);
 return out?{text:out.line,care:out.state==='under'}:null;
}
// The spend guard's record beside a file: what the session reports the guard allowed, whether the prompt sent was the card's, and, where his rule asks for a
// record and the file carries none, that it carries none. card: the number of the card the file names, when the commercial holds it.
export function guardRecordWords(extras:Extras|null,card:number|null):{text:string;care:boolean}[]{
 if(!extras)return [];const out=guardFromRules(extras.raw,extras.no_guard_record?{guard:{set_at:'',set_by:''}}:null,card);
 return out?[{text:out.line,care:out.caution},...(out.prompt?[{text:out.prompt.words,care:out.prompt.caution}]:[])]:[];
}
// What the measuring script found, as the session reports it (release B2): an end card whose picture is the version before it, frame for frame, with only the
// narration new; or a final upscaled from his approved 480p draft, with the window taken and, at a face shot, how close the face is to a plain scale.
export function mediaClaimWords(raw:unknown,versions:readonly {id:string;number:number;hash:string}[]):{text:string;care:boolean}[]{
 const claims=obj(obj(raw).claims),ao=claims.audio_only&&typeof claims.audio_only==='object'?obj(claims.audio_only):null,up=claims.upscale&&typeof claims.upscale==='object'?obj(claims.upscale):null,out:{text:string;care:boolean}[]=[];
 const n=(x:unknown)=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0?x:null,s=(ms:number)=>(ms/1000).toFixed(2).replace(/\.?0+$/,'')+'s';
 if(ao){const t=obj(ao.target),was=versions.find(v=>v.id===t.version_id&&v.hash===t.sha256),frames=n(ao.frames);out.push({text:'Narration re-read · picture unchanged from '+(was?'v'+was.number:'the end card before it')+', frame for frame'+(frames?' ('+frames+' frames)':''),care:!was});}
 if(up){const w=obj(up.window),a=n(w.start_ms),b=n(w.end_ms),from=versions.find(v=>v.hash===up.from_draft_sha256),f=up.face&&typeof up.face==='object'?n(obj(up.face).psnr_milli_db):null;
  out.push({text:'Upscaled from your 480p draft '+(from?'v'+from.number:'(not found here)')+(a!==null&&b!==null?' · window '+s(a)+' to '+s(b):''),care:!from});
  if(f!==null)out.push({text:'Face kept to a plain scale of your approved frames · '+(f/1000).toFixed(1)+' dB',care:f<40000});}
 return out;
}
export function SaidLines({label,lines}:{label:string;lines:readonly {text:string;care:boolean}[]}){
 return lines.length?<section className="lg-card lg-rv-saidcard" aria-label={label}><p className="lg-card-k">{label}</p>{lines.map((l,i)=><p key={i} className={'lg-rv-saidline'+(l.care?' is-care':'')}>{l.care&&<Glyph name="caution"/>}<span>{l.text}</span></p>)}</section>:null;
}

// REAL PHOTOS. Up to four of the commercial's own original photographs and likeness references, the ones whose bytes are stored.
export type Photo={id:string;name:string;url:string;kind:string};
export function photosOf(snapshot:unknown):Photo[]{return photosFromRules(snapshot).filter(photo=>/^\/[^/\\]/.test(photo.url)).map(photo=>({id:photo.source_id,name:photo.name,url:photo.url,kind:photo.kind}));}
// On a desk "Side by side" splits the frame between the file and the photo he picked. On a phone "Hold to compare" swaps the photo in for as long as he holds.
// compare is false where there is no picture to set it against, such as a card or a script.
type PhotosProps={photos:readonly Photo[];picked:string;onPick:(id:string)=>void;side:boolean;onSide?:(on:boolean)=>void;onHold?:(on:boolean)=>void};
export const holdHandlers=(onHold:(on:boolean)=>void)=>({onPointerDown:()=>onHold(true),onPointerUp:()=>onHold(false),onPointerLeave:()=>onHold(false),onPointerCancel:()=>onHold(false),onKeyDown:(e:React.KeyboardEvent)=>{if(e.key===' '||e.key==='Enter'){e.preventDefault();onHold(true);}},onKeyUp:()=>onHold(false),onBlur:()=>onHold(false)});
export function RealPhotos({photos,picked,onPick,side,onSide,onHold}:PhotosProps){
 if(!photos.length)return null;const at=photos.find(p=>p.id===picked)||photos[0];
 return <section className="lg-card lg-rv-photos" aria-label="Real photos"><p className="lg-card-k">Real photos · {photos.length}</p>
  <div className="lg-rv-photorow">{photos.map(p=><button type="button" key={p.id} className={'lg-rv-photo'+(p.id===at.id?' is-picked':'')} aria-pressed={p.id===at.id} aria-label={(p.kind==='original_photo'?'Original photograph':'Likeness reference')+': '+p.name} title={p.name} onClick={()=>onPick(p.id)}><span className="lg-thumb"><img src={p.url} alt="" loading="lazy"/></span></button>)}</div>
  {onSide&&<button type="button" className="lg-btn lg-btn--sm lg-only-desk" aria-pressed={side} onClick={()=>onSide(!side)}><Glyph name="layers"/><span className="lg-btn-t"><span>{side?'Close side by side':'Side by side'}</span></span></button>}
  {onHold&&<button type="button" className="lg-btn lg-btn--sm lg-only-phone" aria-label="Hold to see the real photo in place of the file" {...holdHandlers(onHold)}><Glyph name="layers"/><span className="lg-btn-t"><span>Hold to compare</span></span></button>}</section>;
}

// The parts, laid out. A desk draws each as its card, where the page places it in the column. A phone draws one chip for each, and a chip opens its part as a
// half sheet over the lower part of the screen, so the file stays in view above it and Approve stays one tap. lead: a control that stands first among the chips.
export type StripPart={id:string;chip:string;title:string;care?:boolean;body:ReactNode};
export function DeskParts({parts}:{parts:readonly StripPart[]}){return parts.length?<div className="lg-rv-parts lg-only-desk">{parts.map(p=><Fragment key={p.id}>{p.body}</Fragment>)}</div>:null;}
export function ContextStrip({parts,lead}:{parts:readonly StripPart[];lead?:ReactNode}){
 const [open,setOpen]=useState(''),sheet=useRef<HTMLDialogElement|null>(null),shown=parts.find(p=>p.id===open);
 useEffect(()=>{const el=sheet.current;if(!el)return;if(shown&&!el.open){try{el.showModal();}catch{el.setAttribute('open','');}}else if(!shown&&el.open)el.close();},[shown]);
 if(!parts.length&&!lead)return null;
 return <>
  <div className="lg-rv-strip lg-only-phone" role="group" aria-label="Beside this file">{lead}{parts.map(p=><button type="button" key={p.id} className={'lg-chip'+(p.care?' is-care':'')} aria-haspopup="dialog" onClick={()=>setOpen(p.id)}>{p.care&&<Glyph name="caution"/>}{p.chip}</button>)}</div>
  <dialog ref={sheet} className="lg-sheet lg-glass lg-glass--sheet lg-rv-half" aria-label={shown?.title||'Beside this file'} onClose={()=>setOpen('')} onClick={e=>{if(e.target===e.currentTarget)setOpen('');}}>
   <div className="lg-sheet-head"><h2 className="lg-sheet-title">{shown?.title}</h2><button type="button" className="lg-ibtn lg-ibtn--ring" aria-label="Close" onClick={()=>setOpen('')}><Glyph name="close" size={20}/></button></div>
   <div className="lg-sheet-body">{shown?.body}</div>
  </dialog>
 </>;
}
