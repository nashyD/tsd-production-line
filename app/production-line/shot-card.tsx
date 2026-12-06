'use client';
// A photo beside a name on a card is the commercial's own private source file, read from this Site's own file route.
/* eslint-disable @next/next/no-img-element */
import {useEffect,useState,type ReactNode} from 'react';
import {rulesOf,stillsAtOnce} from '../../lib/production-line/rules';
import {cardState as canonicalState,readCardEntry,canonicalCard as canonicalBody,CARD_ROWS as ROWS,type CardBody as StoredBody,type CardEntry as StoredEntry} from '../../lib/production-line/cards';
import {plainText,TAKE_BACK_MS} from '../../lib/production-line/gate';
import {Glyph,Mark,Refusal,LessonToggle,LessonScope} from './stage-rail';
// The files that build on this one take these two from here, so each has one way in.
export {Glyph,Refusal};

// THE SHOT CARD. Before any still is bought a session sends a free card: what is said, what happens, the camera, what is hidden, what the clip will then do,
// who is in frame, the risks, its answers to his lessons and the exact prompt. It stands on the shot's Reference step, in the frame where the still will later
// stand. Approving a card approves no step and ticks no criterion: it lets the session's own check open the stills the card asks for. Everything a session
// wrote is drawn as plain text. Nothing in this file saves by itself.
//
// Rules, exact-card decisions and canonical bytes are shared with the Site. The adapters below only format what the shared readers accept.
type Obj=Record<string,unknown>;
export const obj=(v:unknown):Obj=>v&&typeof v==='object'&&!Array.isArray(v)?v as Obj:{};
export const list=(v:unknown):unknown[]=>Array.isArray(v)?v:[];
export const own=(o:unknown,key:string):unknown=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.prototype.hasOwnProperty.call(o,key)?(o as Obj)[key]:undefined;
// One line of a session's words, safe to print.
export const said=(v:unknown,max:number):string=>typeof v==='string'?plainText(v,max).trim():'';
const whole=(v:unknown,min:number,max:number):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max?v:null;
// An amount is shown only when it reads as an exact number of a named unit, printed from the whole number itself so it never passes through a fraction.
// Anything else shows no figure, never a zero.
export function amountWords(raw:unknown):string|null{
 const a=obj(raw),amount=a.amount_minor,scale=a.scale,unit=said(a.unit,20);
 if(typeof amount!=='number'||!Number.isSafeInteger(amount)||amount<0||typeof scale!=='number'||!Number.isInteger(scale)||scale<0||scale>6||!/^[A-Z][A-Z0-9_]{1,19}$/.test(unit))return null;
 const digits=String(amount).padStart(scale+1,'0'),whole=digits.slice(0,digits.length-scale).replace(/\B(?=(\d{3})+(?!\d))/g,',');
 return (scale?whole+'.'+digits.slice(-scale):whole)+' '+unit;
}

// His standing rules for one commercial, read from line.rules. A member that is present is on. A commercial that has never had a rule carries no such key.
export type RulesView={cards:{exempt:string[];since:string}|null;lessons:{since:string}|null;likeness:{min:number|null;tries:number|null;since:string}|null;stills:{max:number|null}|null;guard:{since:string}|null};
export const NO_RULES:RulesView={cards:null,lessons:null,likeness:null,stills:null,guard:null};
export function readRules(line:unknown):RulesView{
 const rules=rulesOf(line);if(!rules)return NO_RULES;
 return {cards:rules.cards?{exempt:rules.cards.exempt,since:rules.cards.set_at}:null,lessons:rules.lessons?{since:rules.lessons.set_at}:null,likeness:rules.likeness?{min:rules.likeness.min_hundredths,tries:rules.likeness.tries,since:rules.likeness.set_at}:null,stills:rules.stills?{max:rules.stills.max}:null,guard:rules.guard?{since:rules.guard.set_at}:null};
}
// The card rule covers a shot while it is on and the shot is not among those it leaves as they are.
export const cardCovers=(rules:RulesView,shotId:string|null|undefined):boolean=>!!rules.cards&&!!shotId&&!rules.cards.exempt.includes(shotId);

// What the commercial's record keeps of a shot's cards: each card by its number and hash, and his decisions on them. The text of a card lives apart and is read by its id.
export type CardVersion={id:string;number:number;sha256:string;placed_at:string;by:string;stills:number;quote:string|null;quoted:boolean;people:string[]};
// at: the line's place in the decision as the record holds it, which is how the Site names one line of it.
export type CardLine={row:string;text:string;at:number};
export type CardDecision={id:string;card_id:string;sha256:string;decision:'approved'|'changes_requested'|'withdrawn';stills:number|null;lines:CardLine[];actor:string;created_at:string};
export type CardEntry={versions:CardVersion[];decisions:CardDecision[];record?:StoredEntry};
export function readCards(line:unknown):Record<string,CardEntry>{
 const out:Record<string,CardEntry>={};
 for(const [shot,raw] of Object.entries(obj(own(line,'cards'))).slice(0,60)){
  const record=readCardEntry(raw);if(!record||record==='unread')continue;
  out[shot]={record,versions:record.versions.map(v=>({...v,quote:amountWords(v.quote),quoted:v.quote!==null})),decisions:record.decisions.map(d=>({...d,stills:d.stills??null,lines:(d.lines||[]).map((l,at)=>({row:l.row||'',text:l.text,at}))}))};
 }
 return out;
}
// The newest card of a shot is its current one. How it stands is worked out on read from his decisions on that exact card: an approval, a request for changes,
// or nothing yet. An approval he took back leaves the card waiting on him again. stills is what his approval opened, or what the card asks for while it waits.
export type CardState={current:CardVersion|null;state:'none'|'waiting'|'changes_requested'|'approved';approved_at:string|null;decision_id:string;by:string;stills:number|null;lines:CardLine[];before:{version:CardVersion;lines:CardLine[];decision_id:string}|null};
export function cardStateOf(entry:CardEntry|null|undefined):CardState{
 const record=entry?.record||{versions:(entry?.versions||[]).map(v=>({...v,quote:null})),decisions:(entry?.decisions||[]).map(d=>({...d,...(d.stills===null?{stills:undefined}:{stills:d.stills}),lines:d.lines.map(l=>({...l,row:ROWS.find(r=>r.key===l.row)?.key}))}))};
 const standing=canonicalState(record),current=entry?.versions.find(v=>v.id===standing.current?.id)||null;
 if(!entry||!current)return {current:null,state:'none',approved_at:null,decision_id:'',by:'',stills:null,lines:[],before:null};
 const on=(card:CardVersion)=>entry.decisions.filter(d=>d.card_id===card.id&&d.sha256===card.sha256).sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)),last=on(current).at(-1),state=standing.state;
 const earlier=entry.versions.at(-2),sentBack=earlier?on(earlier).filter(d=>d.decision==='changes_requested').at(-1):undefined;
 return {current,state,approved_at:standing.approved_at,decision_id:last&&state!=='waiting'?last.id:'',by:last&&state!=='waiting'?last.actor:'',stills:standing.stills,lines:state==='changes_requested'?last?.lines||[]:[],before:earlier?{version:earlier,lines:sentBack?.lines||[],decision_id:sentBack?.id||''}:null};
}
// What each reference step of a commercial says about its card, for the bar and the line map. Since 2026-11-04 the shot card step is off the line, so no card
// waits on him, none is sent back to a session and none is still to come: every step reads as its file does.
export type CardWord='waiting'|'sent_back'|'to_come';
export function cardWordsFor(_line:unknown,_shots:readonly {id:string}[]):Record<string,CardWord>{return {};}
// The card the page draws for a shot, which since 2026-11-04 is none. A card a session wrote is its own working note: the ones on record, one commercial's
// eleven he never decided, stay in storage and are drawn nowhere for him. The sheet, the bar and the part beside a file below are reached by nothing.
export const shownCard=(_entry:CardEntry|null|undefined):CardState|null=>null;

// The body of one card, read field by field. Every text is one line, except the prompt, which keeps its line breaks.
export const CAMERA_WORDS:Record<string,string>={front:'From the front',subject_left:'From the subject’s left',subject_right:'From the subject’s right',behind:'From behind',over_left_shoulder:'Over the left shoulder',over_right_shoulder:'Over the right shoulder',top_down:'Top down',low_angle:'Low angle',other:'Other'};
export type LessonAnswers={followed:{n:number;how:string}[];not_followed:{n:number;how:string}[];na:number[];card:number[]};
export type CardBody={produced_by:string;says:string;does:string;framing:string;camera:{side:string;words:string};lens:string;hidden:{what:string;why:string}[];then:string;people:string[];risks:string[];prompt:{model:string;text:string};stills:number|null;quote:string|null;lessons:LessonAnswers|null;revises:{sha256:string;changed:string}|null;questions:string[]};
const answer=(v:unknown)=>list(v).flatMap(item=>{const a=obj(item),n=whole(a.n,1,9999);return n?[{n,how:said(a.how,100)}]:[];}).slice(0,24),numbers=(v:unknown)=>list(v).flatMap(n=>whole(n,1,9999)||[]).slice(0,24);
// A session's answers to his lessons, as a card, a file or a pass carries them. Null when there is no such block.
export function readAnswers(raw:unknown):LessonAnswers|null{const a=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Obj:null;return a?{followed:answer(a.followed),not_followed:answer(a.not_followed),na:numbers(a.na),card:numbers(a.card)}:null;}
// Line breaks are kept, each as one break. Every other character that draws nothing becomes a space, as in any other text a session wrote.
const promptText=(v:unknown):string=>typeof v==='string'?v.replace(/\r\n?/g,'\n').split('\n').map(line=>plainText(line,4000)).join('\n').slice(0,4000).trim():'';
export function readCardBody(raw:unknown):CardBody|null{
 const c=raw&&typeof raw==='object'&&!Array.isArray(raw)?raw as Obj:null;if(!c)return null;const camera=obj(c.camera),prompt=obj(c.prompt),revises=c.revises&&typeof c.revises==='object'?obj(c.revises):null,does=said(c.does,400);
 // A card with nothing that happens in it is no card.
 if(!does)return null;
 return {produced_by:said(c.produced_by,60),says:said(c.says,600),does,framing:said(c.framing,160),camera:{side:typeof camera.side==='string'&&Object.prototype.hasOwnProperty.call(CAMERA_WORDS,camera.side)?camera.side:'',words:said(camera.words,160)},lens:said(c.lens,80),
  hidden:list(c.hidden).map(h=>({what:said(obj(h).what,160),why:said(obj(h).why,240)})).filter(h=>h.what).slice(0,4),then:said(c.then,240),people:list(c.people).map(p=>said(p,60)).filter(Boolean).slice(0,4),risks:list(c.risks).map(r=>said(r,200)).filter(Boolean).slice(0,6),
  prompt:{model:said(prompt.model,120),text:promptText(prompt.text)},stills:whole(c.stills,1,3),quote:amountWords(c.quote),lessons:readAnswers(c.lessons),revises:revises?{sha256:typeof revises.sha256==='string'?revises.sha256:'',changed:said(revises.changed,300)}:null,questions:list(c.questions).map(q=>said(q,300)).filter(Boolean).slice(0,4)};
}
// The rows of the sheet, desk and phone alike. A send-back line names the row it is about by its id.
export const CARD_ROWS=ROWS.map(row=>row.key);
export type CardRowId=typeof CARD_ROWS[number];
export const ROW_LABEL:Record<string,string>={says:'SAYS',does:'DOES',camera:'CAMERA',hidden:'HIDDEN',then:'THEN',who:'WHO',risks:'RISKS',lessons:'LESSONS',prompt:'PROMPT'};
export const rowLabel=(id:string)=>Object.prototype.hasOwnProperty.call(ROW_LABEL,id)?ROW_LABEL[id]:'';
// What each row holds, as text, so one card can be set against the one before it.
const rowText=(b:CardBody):Record<CardRowId,string>=>({says:b.says,does:b.does,camera:[b.camera.side,b.camera.words,b.framing,b.lens].join('|'),hidden:b.hidden.map(h=>h.what+'|'+h.why).join('||'),then:b.then,who:b.people.join('|'),risks:b.risks.join('|'),lessons:JSON.stringify(b.lessons)});
// The rows of a revised card that differ from the card before it. Empty when there is no earlier card to read it against.
export function changedRows(body:CardBody,before:CardBody|null|undefined):CardRowId[]{if(!before)return [];const now=rowText(body),was=rowText(before);return CARD_ROWS.filter(id=>now[id]!==was[id]);}
export const promptWords=(prompt:CardBody['prompt'])=>'The prompt that will be sent · '+prompt.text.length.toLocaleString('en-US')+' character'+(prompt.text.length===1?'':'s')+(prompt.model?' · '+prompt.model:'');

// The canonical form of a card is its JSON with every key in order, and its hash is the SHA-256 of those bytes. A body handed over as text is hashed as it stands.
export const canonicalCard=(card:unknown):string=>typeof card==='string'?card:canonicalBody(card as StoredBody);
export async function cardHash(card:unknown):Promise<string>{return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(canonicalCard(card)))),b=>b.toString(16).padStart(2,'0')).join('');}
// One card, read by its id and held to the hash the commercial's record gives it before a word of it is drawn. loading: on its way. unchecked: what came back is
// another card than the record names. missing: it could not be read. A card never changes once it is stored, so one that was read and checked is kept.
export type CardRead={status:'loading'|'ready'|'unchecked'|'missing';body:CardBody|null};
type Named={id:string;sha256:string};
const KEPT=new Map<string,CardBody>(),LOADING:CardRead={status:'loading',body:null};
export async function fetchCard(endpoint:string,card:Named,get:(url:string)=>Promise<{ok:boolean;json:()=>Promise<unknown>}>=url=>fetch(url,{cache:'no-store'})):Promise<CardRead>{
 const kept=KEPT.get(card.id+':'+card.sha256);if(kept)return {status:'ready',body:kept};
 try{
  const r=await get(endpoint+'&card_id='+encodeURIComponent(card.id)),out=obj(r.ok?await r.json():null);if(out.card_id!==card.id||out.body===undefined||out.body===null)return {status:'missing',body:null};
  if(out.sha256!==card.sha256||await cardHash(out.body)!==card.sha256)return {status:'unchecked',body:null};
  let parsed:unknown=out.body;if(typeof parsed==='string'){try{parsed=JSON.parse(parsed);}catch{parsed=null;}}
  const body=readCardBody(parsed);if(!body)return {status:'missing',body:null};KEPT.set(card.id+':'+card.sha256,body);return {status:'ready',body};
 }catch{return {status:'missing',body:null};}
}
export function useCard(endpoint:string,card:Named|null|undefined):CardRead&{again:()=>void}{
 const id=card?.id||'',sha=card?.sha256||'',key=id+':'+sha,[got,setGot]=useState<{key:string;read:CardRead}>({key:'',read:LOADING}),[turn,setTurn]=useState(0);
 useEffect(()=>{if(!id||!sha)return;let live=true;void fetchCard(endpoint,{id,sha256:sha}).then(read=>{if(live)setGot({key:id+':'+sha,read});});return()=>{live=false;};},[endpoint,id,sha,turn]);
 const again=()=>{setGot({key:'',read:LOADING});setTurn(n=>n+1);};
 return {...(id&&got.key===key?got.read:KEPT.has(key)?{status:'ready' as const,body:KEPT.get(key)!}:LOADING),again};
}

// A request for changes on a card: tap the row that is wrong, type one line. Each line may also be kept as a lesson.
export const CARD_LINES=6,CARD_LINE_TEXT=400;
export type CardDraftLine={row:string;text:string;lesson:boolean};
export type CardComposer={open:boolean;lines:CardDraftLine[];row:string;text:string;lesson:boolean;scope:'all'|'this'};
export const EMPTY_CARD_COMPOSER:CardComposer={open:false,lines:[],row:'',text:'',lesson:false,scope:'all'};
// Tapping a row names it for the line being typed. A line already typed for another row is kept as its own first.
export function pickRow(c:CardComposer,row:string):CardComposer{const text=c.text.trim().slice(0,CARD_LINE_TEXT);return text&&c.row&&c.row!==row&&c.lines.length<CARD_LINES-1?{...c,open:true,lines:[...c.lines,{row:c.row,text,lesson:c.lesson}],row,text:'',lesson:false}:{...c,open:true,row};}
export const keepLine=(c:CardComposer):CardComposer=>{const text=c.text.trim().slice(0,CARD_LINE_TEXT);return text&&c.lines.length<CARD_LINES?{...c,lines:[...c.lines,{row:c.row,text,lesson:c.lesson}],row:'',text:'',lesson:false}:c;};
export const dropLine=(c:CardComposer,index:number):CardComposer=>({...c,lines:c.lines.filter((_,i)=>i!==index)});
// What will be sent: every kept line and the one being typed. Null while there is nothing to send.
export function cardLines(c:CardComposer):CardDraftLine[]|null{const text=c.text.trim().slice(0,CARD_LINE_TEXT),all=[...c.lines,...(text&&c.lines.length<CARD_LINES?[{row:c.row,text,lesson:c.lesson}]:[])];return all.length?all:null;}
// The one request that decides a card. A lower number of stills is sent only when he chose one; a line names its row only when he tapped one.
export function decideCardRequest(shotId:string,card:Named,decision:'approved'|'changes_requested'|'withdrawn',more:{stills?:number|null;lines?:readonly {row:string;text:string}[]}={}):Record<string,unknown>{
 return {action:'decide_card',shot_id:shotId,card_id:card.id,sha256:card.sha256,decision,...(decision==='approved'&&more.stills?{stills:more.stills}:{}),...(decision==='changes_requested'&&more.lines?{lines:more.lines.map(l=>l.row?{row:l.row,text:l.text}:{text:l.text})}:{})};
}
export const stillsWords=(n:number)=>n+' still'+(n===1?'':'s');
// How many stills an approval may open: what the card asks for, and never more than his own rule allows at once.
export const stillsCeiling=(card:Pick<CardVersion,'stills'>,rules:RulesView):number=>Math.max(1,Math.min(card.stills,stillsAtOnce({stills:rules.stills||undefined})));
// What approving opens, in the bar's words. The quote is the session's own, for every still the card asks for together, so it is never divided: with a lower
// number the line says what the card quotes and for how many. A card with no quote says so, and no figure stands in for it.
export function opensWords(card:Pick<CardVersion,'stills'|'quote'>,stills:number):string{
 if(stills===card.stills)return stillsWords(stills)+(card.quote?' · '+card.quote:' · no quote from the session');
 return stillsWords(stills)+(card.quote?' · the card quotes '+card.quote+' for '+card.stills:' · no quote from the session');
}
const clockWords=(iso:string)=>{const at=Date.parse(iso);return Number.isFinite(at)?new Date(at).toLocaleTimeString('en-US',{timeZone:'America/New_York',hour:'numeric',minute:'2-digit'}).replace(/\s/g,' '):'';};

// The two faces of a Reference step that holds both a card and a still: one switch above the frame.
export function FaceSwitch({card,file,face,onFace}:{card:string;file:string;face:'card'|'file';onFace:(face:'card'|'file')=>void}){
 return <div className="lg-rv-faces" role="tablist" aria-label="Card or still">{([['card',card],['file',file]] as const).map(([id,label])=><button type="button" key={id} role="tab" className={'lg-rv-face'+(face===id?' is-current':'')} aria-selected={face===id} onClick={()=>onFace(id)}>{label}</button>)}</div>;
}
// lineExtra: what the page adds under one line of a request for changes he sent on a card, by the decision's id and the line's place in it.
type SheetProps={shot:string;state:CardState;read:CardRead;before?:CardBody|null;photos?:readonly {id:string;url:string;name:string}[];picking?:boolean;picked?:string;onRow?:(row:string)=>void;lessons?:ReactNode;onAgain?:()=>void;lineExtra?:(decisionId:string,index:number)=>ReactNode};
// The sheet. Rows in a fixed order, the one tinted row for what is hidden, and the prompt folded under them. While he writes a request for changes each row is a
// button that names itself for the line he is typing. A card that could not be checked against its hash is said as that and none of it is drawn.
export function ShotCard({shot,state,read,before,photos=[],picking=false,picked='',onRow,lessons,onAgain,lineExtra}:SheetProps){
 const card=state.current;if(!card)return null;
 if(read.status!=='ready'||!read.body)return <div className="lg-rv-read lg-rv-cardsheet" role="region" aria-label={shot+', shot card'}><div className="lg-rv-cardwait" role={read.status==='loading'?'status':'alert'}>
  {read.status==='loading'?<p>Reading card v{card.number}…</p>:<><Glyph name="caution"/><p><b>{read.status==='unchecked'?'This card does not match the hash on record, so none of it is shown.':'Card v'+card.number+' could not be read.'}</b> Nothing was decided.</p>{onAgain&&<button type="button" className="lg-btn lg-btn--sm" onClick={onAgain}><span className="lg-btn-t"><span>Read it again</span></span></button>}</>}</div></div>;
 const b=read.body,changed=changedRows(b,before),side=b.camera.side?CAMERA_WORDS[b.camera.side]:'Side not stated';
 const cells:Record<CardRowId,ReactNode>={
  says:b.says?<span className="lg-rv-cardsays">{b.says}</span>:<span className="lg-rv-cardnone">Nothing is said in this shot.</span>,
  does:<span>{b.does}</span>,
  camera:<span><b>{side}</b>{[b.camera.words,b.framing,b.lens].filter(Boolean).map((part,i)=><span key={i}> · {part}</span>)}</span>,
  hidden:b.hidden.length?<span className="lg-rv-cardlist">{b.hidden.map((h,i)=><span key={i}><b>{h.what}</b>{h.why?<> · {h.why}</>:' · no reason given'}</span>)}</span>:<span className="lg-rv-cardnone">Nothing is hidden, the session says.</span>,
  then:b.then?<span>{b.then}</span>:<span className="lg-rv-cardnone">Not stated.</span>,
  who:<span className="lg-rv-cardwho">{b.people.length?<span>{b.people.join(' · ')}</span>:<span className="lg-rv-cardnone">Nobody real is in frame, the session says.</span>}{b.people.length>0&&photos.length>0&&<span className="lg-rv-cardfaces">{photos.slice(0,4).map(p=><span className="lg-thumb" key={p.id}><img src={p.url} alt={'Real photo: '+p.name} loading="lazy"/></span>)}</span>}</span>,
  risks:b.risks.length?<span className="lg-rv-cardlist">{b.risks.map((r,i)=><span key={i}>{r}</span>)}</span>:<span className="lg-rv-cardnone">None named.</span>,
  lessons:lessons||<span className="lg-rv-cardnone">No lesson is sent to this session.</span>};
 const row=(id:CardRowId)=>{
  const inner=<><span className="lg-rv-cardk">{ROW_LABEL[id]}{changed.includes(id)&&<span className="lg-tag is-care">changed</span>}</span><span className="lg-rv-cardv">{cells[id]}</span></>,cls='lg-rv-cardrow'+(id==='hidden'&&b.hidden.length?' is-tint':'')+(changed.includes(id)?' is-changed':'');
  // The lessons row holds controls of its own while he reads, so it is a button only while he is picking the row that is wrong.
  return picking&&onRow?<button type="button" key={id} className={cls+' is-pick'+(picked===id?' is-picked':'')} aria-pressed={picked===id} aria-label={ROW_LABEL[id]+'. Name this row in your request'} onClick={()=>onRow(id)}>{inner}</button>:<div key={id} className={cls} role="group" aria-label={ROW_LABEL[id]}>{inner}</div>;
 };
 return <div className="lg-rv-read lg-rv-cardsheet" role="region" aria-label={shot+', shot card'} tabIndex={0}><article className="lg-rv-card">
  <p className="lg-rv-cardhead"><b>Shot card v{card.number}</b><span>free · as {b.produced_by||card.by||'a producing session'} wrote it</span></p>
  {state.state==='changes_requested'&&state.lines.length>0&&<div className="lg-rv-cardrev"><div><p className="lg-rv-cardk">You sent this card back with</p><ul className="lg-rv-list">{state.lines.map((l,i)=><li key={i}>{rowLabel(l.row)&&<b>{rowLabel(l.row)} · </b>}{l.text}{state.decision_id&&lineExtra?.(state.decision_id,l.at)}</li>)}</ul></div></div>}
  {(b.revises||state.before)&&<div className="lg-rv-cardrev">{state.before&&state.before.lines.length>0&&<div><p className="lg-rv-cardk">You sent card v{state.before.version.number} back with</p><ul className="lg-rv-list">{state.before.lines.map((l,i)=><li key={i}>{rowLabel(l.row)&&<b>{rowLabel(l.row)} · </b>}{l.text}{state.before?.decision_id&&lineExtra?.(state.before.decision_id,l.at)}</li>)}</ul></div>}
   {b.revises?.changed&&<p><span className="lg-rv-cardk">What changed, as the session says</span>{b.revises.changed}</p>}{state.before&&!before&&<p className="lg-rv-cardnone">Card v{state.before.version.number} could not be read, so the rows that changed are not marked.</p>}</div>}
  <div className="lg-rv-cardrows">{CARD_ROWS.map(row)}</div>
  {b.questions.length>0&&<div className="lg-rv-cardrow" role="group" aria-label="Questions from the session"><span className="lg-rv-cardk">QUESTIONS</span><span className="lg-rv-cardv"><span className="lg-rv-cardlist">{b.questions.map((q,i)=><span key={i}>{q}</span>)}</span></span></div>}
  <details className="lg-rv-prompt"><summary>{promptWords(b.prompt)}</summary><p className="lg-rv-prompttext">{b.prompt.text}</p></details>
 </article></div>;
}
// The card beside the still and beside the clip: what was agreed, in four rows, with the way to the whole card.
export const cardStandsWords=(state:CardState,viewer?:string)=>!state.current?'':'Shot card v'+state.current.number+' · '+(state.state==='approved'?(!viewer||state.by===viewer?'you approved it':'approved on record'):state.state==='changes_requested'?'you sent it back':'waiting on you');
export function CardBeside({state,read,viewer,onOpen}:{state:CardState;read:CardRead;viewer?:string;onOpen?:()=>void}){
 if(!state.current)return null;const b=read.status==='ready'?read.body:null;
 return <section className="lg-card lg-rv-cardbeside" aria-label="Shot card"><p className="lg-card-k">{cardStandsWords(state,viewer)}</p>
  {b?<dl className="lg-rv-cardmini"><div><dt>SAYS</dt><dd>{b.says||'Nothing is said.'}</dd></div><div><dt>DOES</dt><dd>{b.does}</dd></div><div><dt>CAMERA</dt><dd>{[b.camera.side?CAMERA_WORDS[b.camera.side]:'',b.framing,b.lens].filter(Boolean).join(' · ')||'Not stated'}</dd></div>{b.hidden.length>0&&<div className="is-tint"><dt>HIDDEN</dt><dd>{b.hidden.map(h=>h.what+(h.why?' · '+h.why:'')).join('; ')}</dd></div>}</dl>
   :<p className="lg-rv-quiet">{read.status==='loading'?'Reading the card…':read.status==='unchecked'?'The card does not match the hash on record, so it is not shown.':'The card could not be read.'}</p>}
  {onOpen&&<button type="button" className="lg-btn lg-btn--sm" onClick={onOpen}><span className="lg-btn-t"><span>Open card</span></span></button>}</section>;
}

// The seconds an approval of a card can still be taken back for, counted on this browser's clock once a second, from before the approval left it.
function useSecondsLeft(entry:{from:number;until:number}|null):number{
 const [live,setLive]=useState(()=>Date.now()),until=entry?.until||0;useEffect(()=>{if(!until)return;const timer=setInterval(()=>setLive(Date.now()),1000);return()=>clearInterval(timer);},[until]);
 return entry?Math.max(0,Math.ceil((entry.until-Math.max(live,entry.from))/1000)):0;
}
// THE BAR OF A CARD. One decision: approve the card, or send it back with the rows that are wrong. Approve comes alive 800 ms after the card has been drawn.
export type CardTakeBack={from:number;until:number;onTakeBack:()=>void};
type CardBarProps={shot:string;state:CardState;ready:boolean;ceiling:number;stills:number;onStills:(n:number)=>void;composer:CardComposer;onComposer:(next:CardComposer)=>void;lessonsOn:boolean;
 busy:boolean;held:boolean;offline:boolean;viewer:string;takeBack:CardTakeBack|null;next:{title:string;label:string}|null;onApprove:()=>void;onRequest:()=>void;onNext:()=>void;mapButton?:ReactNode;follow?:ReactNode;sweepAll?:ReactNode;file?:{label:string;onOpen:()=>void}|null};
export const cardHold=(p:{ready:boolean;held:boolean;offline:boolean;busy:boolean}):string|null=>p.held?'check your last save first':p.offline?'offline':p.busy?'saving…':!p.ready?'reading the card':null;
export function CardBar(p:CardBarProps){
 const card=p.state.current,c=p.composer,[armedFor,setArmedFor]=useState(''),cardId=card?.id||'',deciding=!!cardId&&p.ready&&!c.open&&p.state.state!=='approved'&&!p.busy,left=useSecondsLeft(p.takeBack);
 useEffect(()=>{if(!deciding)return;const timer=setTimeout(()=>setArmedFor(cardId),800);return()=>{clearTimeout(timer);setArmedFor('');};},[cardId,deciding]);
 if(!card)return null;
 const blocked=p.busy||p.held||p.offline,nextButton=p.next?<button type="button" className="lg-btn lg-btn--primary" onClick={p.onNext}><span className="lg-btn-t"><span>{p.next.title}</span><span className="lg-btn-2">{p.next.label}</span></span></button>:null;
 if(c.open){
  const ready=cardLines(c),full=c.lines.length>=CARD_LINES,keeps=p.lessonsOn?(ready||[]).filter(l=>l.lesson).length:0;
  return <>{p.follow}<div className="lg-bar lg-glass lg-over-media is-composing" role="group" aria-label="Request changes to this card">
   {c.lines.length>0&&<ol className={'lg-pinlist'+(p.lessonsOn?' has-lessons':'')} aria-label="Lines in this request">{c.lines.map((l,i)=><li className="lg-pinrow" key={i}><span className="lg-pinno">{i+1}</span><span>{rowLabel(l.row)&&<b>{rowLabel(l.row)} · </b>}{l.text}</span>{p.lessonsOn&&<LessonToggle on={l.lesson} onToggle={lesson=>p.onComposer({...c,lines:c.lines.map((x,j)=>j===i?{...x,lesson}:x)})}/>}<button type="button" className="lg-ibtn" aria-label={'Remove line '+(i+1)} onClick={()=>p.onComposer(dropLine(c,i))}><Glyph name="close" size={16}/></button></li>)}</ol>}
   <p className={'lg-bar-line'+(p.lessonsOn?' lg-rv-lessonline':'')}>{p.lessonsOn&&(c.lesson||c.lines.some(l=>l.lesson))?<LessonScope scope={c.scope} onScope={scope=>p.onComposer({...c,scope})}/>:c.row?'Type one line about '+rowLabel(c.row)+'. Return adds another.':'Tap the row that is wrong, then type one line.'}{p.lessonsOn&&<LessonToggle on={c.lesson} disabled={!c.text.trim()} onToggle={lesson=>p.onComposer({...c,lesson})}/>}</p>
   <div className="lg-bar-row"><button type="button" className="lg-ibtn lg-only-phone" aria-label="Cancel" onClick={()=>p.onComposer(EMPTY_CARD_COMPOSER)}><Glyph name="close" size={20}/></button><button type="button" className="lg-btn lg-btn--quiet lg-only-desk" onClick={()=>p.onComposer(EMPTY_CARD_COMPOSER)}><span className="lg-btn-t"><span>Cancel</span></span></button>
    <label className="lg-field">{c.row&&<span className="lg-field-l">{rowLabel(c.row)}</span>}<span className="lg-sr">One line about what should change on this card</span><input className="lg-input" type="text" maxLength={CARD_LINE_TEXT} value={c.text} disabled={full} placeholder={full?'Six lines is the most one request carries':'What should change?'} onChange={e=>p.onComposer({...c,text:e.currentTarget.value})} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();p.onComposer(keepLine(c));}else if(e.key==='Escape')p.onComposer(EMPTY_CARD_COMPOSER);}}/></label>
    <button type="button" className="lg-btn lg-btn--primary" disabled={!ready||blocked} onClick={p.onRequest}><span className="lg-btn-t"><span>{p.busy?'Sending…':ready?<>Send {ready.length}<span className="lg-only-desk"> change{ready.length===1?'':'s'}</span></>:'Send'}</span>{keeps>0&&<span className="lg-btn-2"><span className="lg-only-desk">and keep </span><span className="lg-only-phone">+ </span>{keeps} lesson{keeps===1?'':'s'}</span>}</span></button></div>
  </div></>;
 }
 const opens=opensWords(card,p.state.state==='approved'?p.state.stills||card.stills:p.stills);
 if(p.state.state==='approved'){
  const who=p.state.by===p.viewer?'you':'on record',when=p.state.approved_at?clockWords(p.state.approved_at):'';
  return <>{p.follow}<div className="lg-bar lg-glass lg-over-media" role="group" aria-label="Your decision on this card">
   <p className="lg-bar-status" role="status"><Mark look="draft_approved"/><span>Card approved · {who}{when?' · '+when:''}</span></p>
   <p className="lg-bar-line">{p.takeBack&&left>0?<>After {TAKE_BACK_MS/1000} s the session may buy <b>{opens}</b></>:<>The session may buy <b>{opens}</b></>}</p>
   <div className="lg-bar-row">{p.mapButton}{p.takeBack&&left>0?<button type="button" className="lg-btn" disabled={blocked} aria-label={'Take back your approval of this card. '+left+' seconds left'} onClick={p.takeBack.onTakeBack}><span className="lg-ring" style={{'--lg-left':left/(TAKE_BACK_MS/1000)} as React.CSSProperties} aria-hidden="true"/><span className="lg-btn-t"><span>Take back</span><span className="lg-btn-2">{left} s left</span></span></button>
    :<button type="button" className="lg-btn lg-btn--stack" disabled={blocked||!p.ready} onClick={()=>p.onComposer({...c,open:true})}><span className="lg-btn-t"><span>Request changes</span></span></button>}{p.file&&<button type="button" className="lg-btn" onClick={p.file.onOpen}><span className="lg-btn-t"><span>{p.file.label}</span></span></button>}{nextButton}</div>
  </div></>;
 }
 const hold=cardHold(p),armed=armedFor===card.id,live=hold===null&&armed,lower=p.ceiling<card.stills;
 return <>{p.follow}<div className="lg-bar lg-glass lg-over-media" role="group" aria-label="Your decision on this card">
  {p.state.state==='changes_requested'&&<p className="lg-bar-status" role="status"><Mark look="changes_requested"/><span>You sent card v{card.number} back</span></p>}
  {/* What approving opens and the stepper that lowers it share one line on a phone, so the bar stays low and the card stays in view. */}
  <div className="lg-rv-cardopens"><p className="lg-bar-line"><span>Free. Approving opens <b>{opens}</b></span>{lower&&<span className="lg-rv-barcap">the card asks for {card.stills}, your rule allows {p.ceiling} at once</span>}</p>
  {p.ceiling>1&&<div className="lg-rv-stepper" role="group" aria-label="How many stills to open"><button type="button" className="lg-ibtn lg-ibtn--ring" disabled={p.stills<=1} aria-label="One still fewer" onClick={()=>p.onStills(p.stills-1)}><Glyph name="minus" size={18}/></button><span role="status" aria-label={stillsWords(p.stills)}>{p.stills}</span><button type="button" className="lg-ibtn lg-ibtn--ring" disabled={p.stills>=p.ceiling} aria-label="One still more" onClick={()=>p.onStills(p.stills+1)}><Glyph name="plus" size={18}/></button></div>}</div>
  <div className="lg-bar-row">{p.mapButton}{p.sweepAll}
   <button type="button" className="lg-btn lg-btn--stack" disabled={blocked||!p.ready} onClick={()=>p.onComposer({...c,open:true})}><span className="lg-btn-t"><span>Request changes</span><span className="lg-btn-2">tap the row that is wrong</span></span></button>
   <button type="button" className="lg-btn lg-btn--primary" aria-disabled={hold?true:undefined} data-armed={!hold&&!armed?'false':undefined} aria-label={'Approve card'+(hold?'. Not ready: '+hold:'')} onClick={()=>{if(live)p.onApprove();}}><span className="lg-btn-t"><span>Approve card</span>{hold&&<span className="lg-btn-2">{hold}</span>}</span></button></div>
 </div></>;
}
