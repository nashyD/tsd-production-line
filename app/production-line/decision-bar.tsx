'use client';
import {useEffect,useState} from 'react';
import {TAKE_BACK_MS} from '../../lib/production-line/gate';
import {MARKS_BLOCK_BY_DEFAULT,APPROVAL_MAY_CLOSE_NOTES,MAX_MARKS as SERVER_MAX_MARKS} from '../../server/production-line/loop-switches';
import {statusFor,type Line} from '../../lib/production-line/model';
import {Glyph,Mark,LessonToggle,LessonScope} from './stage-rail';

// The one bar where he decides. Approve sends every criterion of the step in one review request. The two ticks for audio and video
// are his own: nothing here sets them, and the page clears them for each version. Request changes sends the decision and its pins
// in one review request. Nothing in this file saves by itself.

// Assumed for tonight and still to be confirmed by the owner before publishing. Each is one switch.
// A pin added while requesting changes holds the step until it is closed.
export const PINS_MUST_FIX=MARKS_BLOCK_BY_DEFAULT;
// His approval closes the earlier notes of the step that the button names.
export const APPROVAL_CLOSES_NOTES=APPROVAL_MAY_CLOSE_NOTES;
export const TAKE_BACK_SECONDS=TAKE_BACK_MS/1000,MAX_MARKS=SERVER_MAX_MARKS;

// A spot is a place on a picture or a moment in audio or video. A script has neither, so a mark on one is his words alone and its spot is null.
export type Spot={x:number;y:number}|{start_ms:number;end_ms:number};
// lesson: he asked for this line to be kept as a standing lesson as well. It is sent as a request of its own after the decision is saved, and the decision never waits on it.
export type DraftMark={text:string;spot:Spot|null;lesson?:boolean};
// words: the request is being written on a script, where each line he adds stands as words alone. lesson: the toggle of the line being typed. scope: how far a kept lesson reaches.
export type Composer={open:boolean;marks:DraftMark[];spot:Spot|null;text:string;words?:boolean;lesson?:boolean;scope?:'all'|'this'};
export const EMPTY_COMPOSER:Composer={open:false,marks:[],spot:null,text:''};
export const clock=(ms:number)=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');
// The moment the player is on, in milliseconds, and never past the stored length of the file: a browser may read the same bytes a few milliseconds longer than the record says.
export const clampMoment=(seconds:number,durationMs:number|null|undefined)=>{const at=Number.isNaN(seconds)?0:Math.max(0,Math.round(seconds*1000));return typeof durationMs==='number'&&durationMs>0?Math.min(durationMs,at):Number.isFinite(at)?at:0;};
export const spotWords=(spot:Spot|null)=>!spot?'words':'x' in spot?'pin':clock(spot.start_ms);
// Shot S2a being typed is a mark of its own when it has a spot, or when it follows other lines on a script.
const pending=(c:Composer):DraftMark[]=>c.text.trim()&&(c.spot||(c.words&&c.marks.length))?[{text:c.text.trim().slice(0,2000),spot:c.spot,...(c.lesson?{lesson:true}:{})}]:[];
// The toggle belongs to the line being typed. Once that line is kept as a row the toggle starts again for the next.
const next=(c:Composer)=>c.lesson?{lesson:false}:{};
// A tap on the picture, or "mark this moment". A line already typed for the spot before it is kept as its own row first.
export function placeSpot(c:Composer,spot:Spot):Composer{
 const ready=pending(c);if(c.marks.length+ready.length>=MAX_MARKS)return {...c,open:true};
 return ready.length?{...c,open:true,marks:[...c.marks,...ready],spot,text:'',...next(c)}:{...c,open:true,spot};
}
// Return keeps the line as a mark and clears the field for the next. On a script the first line is kept too, so several can be sent.
export const commitLine=(c:Composer):Composer=>{const text=c.text.trim().slice(0,2000);return text&&(c.spot||c.words)&&c.marks.length<MAX_MARKS?{...c,open:true,marks:[...c.marks,{text,spot:c.spot,...(c.lesson?{lesson:true}:{})}],spot:null,text:'',...next(c)}:c;};
export const toggleMarkLesson=(c:Composer,index:number):Composer=>({...c,marks:c.marks.map((m,i)=>i===index?{...m,lesson:!m.lesson}:m)});
// Opening the request on a script, a PDF or any file that takes no pin.
export const openComposer=(c:Composer,words:boolean):Composer=>({...c,open:true,...(words?{words:true}:{})});
export const removeMark=(c:Composer,index:number):Composer=>({...c,marks:c.marks.filter((_,i)=>i!==index)});
// What a request for changes will carry: each pinned line as a mark, and one note. A line with no spot is the note itself;
// otherwise the note repeats the pinned lines, so the decision reads whole wherever it is shown. Null while there is nothing to send.
export function composed(c:Composer):{note:string;marks:DraftMark[];count:number}|null{
 const marks=[...c.marks,...pending(c)],general=c.spot||(c.words&&c.marks.length)?'':c.text.trim();if(!marks.length&&!general)return null;
 return {note:(general||marks.map(m=>m.text).join('\n')).slice(0,4000),marks,count:marks.length+(general?1:0)};
}
export const marksPayload=(marks:DraftMark[])=>marks.map(m=>({text:m.text,blocking:PINS_MUST_FIX,...(m.spot||{})}));
// Which lines of the request are also to be kept as lessons: the general line, which is saved as the decision's own note, and each pinned line by its place among
// the marks, which is the place of its note in the server's answer. Worked out the way composed() works out what is sent, so the two cannot disagree.
export function composedLessons(c:Composer):{general:boolean;marks:number[];count:number}{
 const marks=[...c.marks,...pending(c)],general=c.spot||(c.words&&c.marks.length)?'':c.text.trim(),picked=marks.flatMap((m,i)=>m.lesson?[i]:[]),own=!!general&&!!c.lesson;
 return {general:own,marks:picked,count:picked.length+(own?1:0)};
}

// The open notes of this step that sit on earlier versions. The server takes no other note in closes_note_ids.
export const earlierOpenNotes=(line:Pick<Line,'notes'>,stepId:string,versionId:string)=>line.notes.filter(n=>n.node_id===stepId&&n.version_id!==versionId&&!n.resolved_at);
export const notesToClose=(line:Pick<Line,'notes'>,stepId:string,versionId:string):string[]=>APPROVAL_CLOSES_NOTES?earlierOpenNotes(line,stepId,versionId).map(n=>n.id):[];
// What would still hold the approval once those notes are closed, worked out with the application's own rule on a copy of the line.
export function reasonsAfterClosing(line:Line,stepId:string,available:Record<string,boolean>,closes:string[],asRead:string[]):string[]{
 if(!closes.length)return asRead;
 try{const ids=new Set(closes);return statusFor({...line,notes:line.notes.map(n=>ids.has(n.id)?{...n,resolved_at:'closing'}:n)},stepId,available).reasons;}catch{return asRead;}
}
// option: the letter of the option on screen, where the step holds a set of stills. The button then names what it decides.
export function approveWords(mode:'pilot'|'validation',closes:number,part?:{count:number;of:number}|null,option?:string|null):string{
 return (mode==='validation'?'Record test approval':'Approve'+(option?' option '+option:''))+(part?' '+part.count+' of '+part.of:'')+(closes>0?' and close '+closes+' note'+(closes===1?'':'s'):'');
}
export type Hold={current:boolean;withdrawn:boolean;held:boolean;offline:boolean;busy:boolean;reasons:string[];loaded:boolean;needsWatched:boolean;watched:boolean;needsHeard:boolean;heard:boolean;criteria:number};
// Why Approve is not ready yet, in the few words that fit under it. Null means it is ready.
export function approveHold(h:Hold):string|null{
 if(!h.current)return 'this version was replaced';if(h.withdrawn)return 'withdrawn by the producer';if(h.held)return 'check your last save first';if(h.offline)return 'offline';if(h.busy)return 'saving…';
 if(h.reasons.length)return h.reasons.length+' thing'+(h.reasons.length===1?'':'s')+' to settle first';
 if(!h.loaded)return 'loading the file';
 const ticks=(h.needsWatched&&!h.watched?1:0)+(h.needsHeard&&!h.heard?1:0);if(ticks)return ticks+' tick'+(ticks===1?'':'s')+' to go';
 return h.criteria<1?'tick at least one':null;
}
// The one test a tap on Approve has to pass: nothing holds it, and the file has been on screen long enough to be seen.
export const approveLive=(hold:string|null,armed:boolean)=>hold===null&&armed;
export const secondsLeft=(until:number,now:number)=>Math.max(0,Math.ceil((until-now)/1000));

export type BarStep={id:string;title:string;role:string;scopes:string[];state:string};
// One approval that can still be taken back. from and until are on this browser's own clock, counted from before the approval left it.
// The page keeps one for each approval made in the last half minute, so approvals made seconds apart each keep their own.
// card: the approval is of a shot card, which is taken back by its own request. version_id then holds the card's id.
export type TakeBack={version_id:string;step_id:string;label:string;from:number;until:number;card?:{shot_id:string;sha256:string}};
export type BarProps={mode:'pilot'|'validation';step?:BarStep;version?:{id:string;number:number;mime:string};current:boolean;currentNumber:number|null;
 withdrawn:boolean;loaded:boolean;busy:boolean;offline:boolean;held:boolean;needsWatched:boolean;needsHeard:boolean;watched:boolean;heard:boolean;onWatched:(on:boolean)=>void;onHeard:(on:boolean)=>void;
 reasons:string[];closes:number;approved:{words:string;draft:boolean}|null;sentBack:boolean;relayed?:boolean;waitingWords:string;
 thing:string;cost:string|null;opens:{label:string;quote:string|null}|null;cap?:string|null;locked?:string|null;
 composer:Composer;onComposer:(next:Composer)=>void;mediaTime?:()=>number|null;part:string[]|null;onPart:(next:string[]|null)=>void;
 takeBacks:readonly TakeBack[];now:number;next:{label:string;left:number;title?:string;place?:string}|null;waiting:number;
 onApprove:(scopes:string[])=>void;onRequest:()=>void;onTakeBack:(entry:TakeBack)=>void;onNext:()=>void;onOpenCurrent:()=>void;onMap:()=>void;onAdd?:()=>void;onTakeBackDraft?:()=>void;home?:string;delivery?:BarDelivery|null;
 lessonsOn?:boolean;option?:BarOption|null;caution?:string|null;underGate?:string|null;beside?:{status:string;line:string}|null;assembly?:BarAssembly|null};
// The assembly sent with a final that is not bound yet: one line on what it is, its items behind See items, and his Confirm. While it is
// shown, Approve binds the export first and reads Bind and approve.
export type BarAssembly={words:string;items:string[];onConfirm:()=>void};
// The option on screen, where the step holds a set of stills: its letter, and the set in the bar's words, "2 stills · 5.50 HF".
export type BarOption={letter:string;words:string};
// lessonsOn: a line of a request for changes may also be kept as a lesson. caution: one line above Approve, said when the session reports a lesson it did not
// follow. underGate: the version is one he put up himself from a take held back under his likeness gate. beside: the version on screen stands beside its step
// and nothing can be decided on it here, with the words for why.
// Where a decision has got to, as one ready line. closed: nothing is carrying it to the session, and href opens the relay window of this commercial, in the window named by target.
// unread: it is in the session's folder, nothing has read it and the relay window is closed. The same link is drawn beside it, and the line stays quiet.
export type BarDelivery={state:'saved'|'carried'|'seen'|'closed'|'unread';text:string;href?:string;target?:string};
const TickArt=()=><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5.5 12.5l4.2 4.2L18.5 7.6"/></svg>;
// The button that opens the line map on a phone, with the number that waits on him.
export function MapButton({waitingWords,waiting,onMap}:{waitingWords:string;waiting:number;onMap:()=>void}){return <button type="button" className="lg-ibtn lg-ibtn--ring lg-ibtn--lg lg-only-phone" aria-label={'Line map. '+waitingWords} onClick={onMap}><Glyph name="list" size={20}/>{waiting>0&&<b className="lg-badge">{waiting}</b>}</button>;}
// The seconds an approval can still be taken back for, counted on this browser's clock once a second.
export function useSecondsLeft(entry:Pick<TakeBack,'from'|'until'>|null|undefined):number{
 const [live,setLive]=useState(()=>Date.now()),until=entry?.until||0;useEffect(()=>{if(!until)return;const timer=setInterval(()=>setLive(Date.now()),1000);return()=>clearInterval(timer);},[until]);
 return entry?secondsLeft(entry.until,Math.max(live,entry.from)):0;
}
// The most recent approval that can still be taken back, other than the one the bar below speaks for. A bar that is not the decision bar draws it above itself.
export function TakeBackPill({takeBacks,skip='',disabled=false,onTakeBack}:{takeBacks:readonly TakeBack[];skip?:string;disabled?:boolean;onTakeBack:(entry:TakeBack)=>void}){
 const other=[...takeBacks].filter(t=>t.version_id!==skip).sort((a,b)=>b.until-a.until)[0]||null,left=useSecondsLeft(other);
 return other&&left>0?<button type="button" className="lg-follow lg-over-media" disabled={disabled} aria-label={'Take back your approval of '+other.label+'. '+left+' seconds left'} onClick={()=>onTakeBack(other)}><span className="lg-ring" style={{'--lg-left':left/TAKE_BACK_SECONDS} as React.CSSProperties} aria-hidden="true"/>Take back {other.label} · {left} s</button>:null;
}
const Tick=({label,on,set,disabled}:{label:string;on:boolean;set:(on:boolean)=>void;disabled?:boolean})=><label className="lg-tick"><input type="checkbox" checked={on} disabled={disabled} onChange={e=>set(e.currentTarget.checked)}/><span className="lg-box"><TickArt/></span><span>{label}</span></label>;

export default function DecisionBar(p:BarProps){
 const {step,version,composer}=p,[live,setLive]=useState(()=>Date.now()),[armedFor,setArmedFor]=useState(''),[moment,setMoment]=useState<number|null>(null),part=p.part,setPart=p.onPart;
 const versionId=version?.id||'',until=Math.max(0,...p.takeBacks.map(t=>t.until)),armed=!!versionId&&armedFor===versionId;
 // Approve cannot be reached by a tap that was already on its way. It comes alive 800 ms after the file has loaded and the bar has become the one he decides on,
 // and that wait starts again each time it does: after Send (where Approve takes the place of the Send button), after a take-back, and after any save.
 const fileLoaded=p.loaded,deciding=!!versionId&&p.current&&!composer.open&&!p.approved&&!p.busy;
 useEffect(()=>{if(!fileLoaded||!versionId||!deciding)return;const timer=setTimeout(()=>setArmedFor(versionId),800);return()=>{clearTimeout(timer);setArmedFor('');};},[versionId,fileLoaded,deciding]);
 // Request changes on a clip says which moment it will pin. Only this bar reads the player's clock, twice a second.
 const readTime=p.mediaTime,timed=!!version&&/^(video|audio)\//.test(version.mime)&&p.current&&!composer.open;useEffect(()=>{if(!timed||!readTime)return;const timer=setInterval(()=>setMoment(readTime()),500);return()=>clearInterval(timer);},[timed,readTime,versionId]);
 // The seconds left are counted from this browser's clock from the first frame, so a bar drawn after the time is up never offers the take-back.
 useEffect(()=>{if(!until)return;const timer=setInterval(()=>setLive(Date.now()),1000);return()=>clearInterval(timer);},[until]);
 // Each approval keeps its own half minute. The one for the version on screen is offered in the bar; the pill above follows the most recent of the others.
 const open=p.takeBacks.map(entry=>({entry,left:secondsLeft(entry.until,Math.max(live,entry.from))})).filter(t=>t.left>0),mine=open.find(t=>t.entry.version_id===versionId)||null;
 const inBar=!!mine&&!!p.approved&&p.current&&!composer.open,other=open.filter(t=>!(inBar&&t===mine)).sort((a,b)=>b.entry.until-a.entry.until)[0]||null,left=mine?.left||0;
 const media=version?(version.mime.startsWith('image/')?'image':/^(video|audio)\//.test(version.mime)?'timed':'document'):'none';
 const mapButton=<button type="button" className="lg-ibtn lg-ibtn--ring lg-ibtn--lg lg-only-phone" aria-label={'Line map. '+p.waitingWords} onClick={p.onMap}><Glyph name="list" size={20}/>{p.waiting>0&&<b className="lg-badge">{p.waiting}</b>}</button>;
 const follow=other?<button type="button" className="lg-follow lg-over-media" disabled={p.busy||p.held||p.offline} aria-label={'Take back your approval of '+other.entry.label+'. '+other.left+' seconds left'} onClick={()=>p.onTakeBack(other.entry)}><span className="lg-ring" style={{'--lg-left':other.left/TAKE_BACK_SECONDS} as React.CSSProperties} aria-hidden="true"/>Take back {other.entry.label} · {other.left} s</button>:null;
 // With nothing left waiting in this commercial, the one primary leads to all of them.
 const nextButton=!p.next?(p.home&&p.waiting===0?<a className="lg-btn lg-btn--primary" href={p.home}><span className="lg-btn-t"><span>All commercials</span></span></a>:null):<button type="button" className="lg-btn lg-btn--primary" onClick={p.onNext}><span className="lg-btn-t"><span>{p.next.title||'Next waiting'}</span><span className="lg-btn-2">{p.next.label}{p.next.place?<span className="lg-only-desk"> · {p.next.place}</span>:p.next.left>0&&<span className="lg-only-desk"> · {p.next.left} left</span>}</span></span></button>;
 // Where his decision has got to. It is quiet while it is on its way or has arrived, and is then plain text: its time moves on with every read, and a reader of the
 // screen is not told so each time. When nothing is carrying it, it is a caution that is announced, with the way to the relay window; a phone cannot run that
 // window, so there the link gives way to where it runs. In the folder and unread with the relay window closed, the line stays quiet and carries the same link.
 const delivery=p.delivery?<p className={'lg-bar-line lg-rv-delivery'+(p.delivery.state==='closed'?' is-care':'')} role={p.delivery.state==='closed'?'status':undefined}>{p.delivery.state==='closed'&&<Glyph name="caution"/>}<span>{p.delivery.text}</span>{(p.delivery.state==='closed'||p.delivery.state==='unread')&&p.delivery.href&&<><a className="lg-link lg-rv-openrelay" href={p.delivery.href} target={p.delivery.target}>Open the relay window</a><span className="lg-rv-onmac">It runs in your browser on the Mac.</span></>}</p>:null;
 // Composing a request for changes: his pins as full lines, one line of text, and one Send.
 if(version&&p.current&&composer.open){
  const ready=composed(composer),number=composer.marks.length+1,full=composer.marks.length>=MAX_MARKS,blocked=p.busy||p.held||p.offline||p.withdrawn,keeps=p.lessonsOn?composedLessons(composer).count:0,anyLesson=!!p.lessonsOn&&(!!composer.lesson||composer.marks.some(m=>m.lesson));
  const markNow=()=>{const at=p.mediaTime?.();if(at!==null&&at!==undefined)p.onComposer(placeSpot(composer,{start_ms:at,end_ms:at}));};
  return <>{follow}<div className="lg-bar lg-glass lg-over-media is-composing" role="group" aria-label="Request changes">
   {composer.marks.length>0&&<ol className={'lg-pinlist'+(p.lessonsOn?' has-lessons':'')} aria-label={media==='document'?'Lines in this request':'Pins in this request'}>{composer.marks.map((m,i)=><li className="lg-pinrow" key={i}><span className="lg-pinno">{i+1}</span><span>{m.spot&&!('x' in m.spot)?clock(m.spot.start_ms)+' · ':''}{m.text}</span>{p.lessonsOn&&<LessonToggle on={!!m.lesson} onToggle={()=>p.onComposer(toggleMarkLesson(composer,i))}/>}<button type="button" className="lg-ibtn" aria-label={'Remove '+(m.spot?'pin ':'line ')+(i+1)} onClick={()=>p.onComposer(removeMark(composer,i))}><Glyph name="close" size={16}/></button></li>)}</ol>}
   <p className={'lg-bar-line'+(p.lessonsOn?' lg-rv-lessonline':'')}>{anyLesson?<LessonScope scope={composer.scope||'all'} onScope={scope=>p.onComposer({...composer,scope})}/>:p.opens?<>Sending it back holds the <b>{p.opens.label}{p.opens.quote?' · '+p.opens.quote:''}</b></>:media==='image'?'Tap the picture to pin what should change, then type one line.':media==='timed'?'Mark the moment, then type one line.':composer.marks.length?'Each line is sent as its own note.':'Type what should change. Return adds another line.'}{p.lessonsOn&&<LessonToggle on={!!composer.lesson} disabled={!composer.text.trim()} onToggle={lesson=>p.onComposer({...composer,lesson})}/>}</p>
   <div className="lg-bar-row"><button type="button" className="lg-ibtn lg-only-phone" aria-label="Cancel" onClick={()=>p.onComposer(EMPTY_COMPOSER)}><Glyph name="close" size={20}/></button><button type="button" className="lg-btn lg-btn--quiet lg-only-desk" onClick={()=>p.onComposer(EMPTY_COMPOSER)}><span className="lg-btn-t"><span>Cancel</span></span></button>
    {media==='timed'&&<button type="button" className="lg-ibtn lg-ibtn--ring" disabled={full} aria-label="Mark the moment you are on" title="Mark the moment you are on" onClick={markNow}><Glyph name="clock" size={20}/></button>}
    {media==='document'&&<button type="button" className="lg-ibtn lg-ibtn--ring" disabled={full||!composer.text.trim()} aria-label="Keep this line and add another" title="Keep this line and add another" onClick={()=>p.onComposer(commitLine({...composer,words:true}))}><Glyph name="plus" size={20}/></button>}
    <label className="lg-field">{composer.spot&&<span className="lg-pinno" aria-hidden="true">{number}</span>}{composer.spot&&!('x' in composer.spot)&&<span className="lg-field-l">{clock(composer.spot.start_ms)}</span>}<span className="lg-sr">{composer.spot?'One line for pin '+number:'One line about what should change'}</span><textarea className="lg-input" autoFocus rows={2} maxLength={2000} value={composer.text} placeholder={composer.spot?'What should change here?':'What should change?'} onChange={e=>p.onComposer({...composer,text:e.currentTarget.value})} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();p.onComposer(commitLine(media==='document'?{...composer,words:true}:composer));}else if(e.key==='Escape')p.onComposer(EMPTY_COMPOSER);}}/></label>
    <button type="button" className="lg-btn lg-btn--primary" disabled={!ready||blocked} onClick={p.onRequest}><span className="lg-btn-t"><span>{p.busy?'Sending…':ready?<>Send {ready.count}<span className="lg-only-desk"> change{ready.count===1?'':'s'}</span></>:'Send'}</span>{ready&&keeps>0&&<span className="lg-btn-2"><span className="lg-only-desk">and keep </span><span className="lg-only-phone">+ </span>{keeps} lesson{keeps===1?'':'s'}</span>}</span></button></div>
  </div></>;
 }
 // Nothing to decide on: no file yet, or a version that has been replaced. A step with no file reads Locked whenever the rail reads it locked, with what opens it.
 if(!step||!version){
  const shut=step?.state!=='skipped'&&(step?.state==='locked'||!!p.locked),why=p.locked&&p.locked!=='Locked'?p.locked:p.reasons.length>0?p.reasons[0]+(p.reasons.length>1?' and '+(p.reasons.length-1)+' more':''):'';
  return <>{follow}<div className="lg-bar lg-glass lg-over-media" role="group" aria-label="Your decision"><p className="lg-bar-status" role="status">{step?.state==='skipped'?'Not reviewed here':shut?'Locked':'No file here yet'}</p>{shut&&why&&<p className="lg-bar-line">{why}</p>}{delivery}<div className="lg-bar-row">{mapButton}{p.onAdd&&<button type="button" className="lg-btn" onClick={p.onAdd}><span className="lg-btn-t"><span>Add a file</span></span></button>}{nextButton}</div></div></>;
 }
 // A replaced version is not decided on. The one exception is the 480p draft he approved under a 1080p final that is not approved: its approval can still be taken back here.
 if(!p.current)return <>{follow}<div className="lg-bar lg-glass lg-over-media" role="group" aria-label="Your decision"><p className="lg-bar-status" role="status">{p.beside?p.beside.status:'Version '+(p.currentNumber??'')+' replaced this one'}</p>{p.beside&&<p className="lg-bar-line">{p.beside.line}</p>}{delivery}{p.onTakeBackDraft&&<p className="lg-bar-line">You approved this draft, and the final made from it is not approved yet.</p>}{p.onTakeBackDraft&&<div className="lg-bar-row"><button type="button" className="lg-btn lg-btn--wide" disabled={p.busy||p.held||p.offline} onClick={p.onTakeBackDraft}><span className="lg-btn-t"><span>Take back this draft’s approval</span></span></button></div>}<div className="lg-bar-row">{mapButton}<button type="button" className="lg-btn lg-btn--primary" onClick={p.onOpenCurrent}><span className="lg-btn-t"><span>{p.currentNumber===null?'Back to the step':'Open v'+p.currentNumber+', the current version'}</span></span></button></div></div></>;
 const blocked=p.busy||p.held||p.offline;
 if(p.approved)return <>{follow}<div className="lg-bar lg-glass lg-over-media" role="group" aria-label="Your decision">
  <p className="lg-bar-status" role="status"><Mark look={p.approved.draft?'draft_approved':'approved'}/><span>{p.approved.words}</span></p>
  {delivery}
  {mine&&<p className="lg-bar-line">{p.opens?<>After {TAKE_BACK_SECONDS} s the session may buy <b>{p.opens.label}{p.opens.quote?' · '+p.opens.quote:''}</b></>:<>You can take this back for {TAKE_BACK_SECONDS} seconds.</>}</p>}
  <div className="lg-bar-row">{mapButton}{mine&&<button type="button" className="lg-btn" disabled={blocked} aria-label={'Take back this approval. '+left+' seconds left'} onClick={()=>p.onTakeBack(mine.entry)}><span className="lg-ring" style={{'--lg-left':left/TAKE_BACK_SECONDS} as React.CSSProperties} aria-hidden="true"/><span className="lg-btn-t"><span>Take back</span><span className="lg-btn-2">{left} s left</span></span></button>}
   {!mine&&<button type="button" className="lg-btn lg-btn--stack" disabled={blocked||p.withdrawn} onClick={()=>p.onComposer(openComposer(composer,media==='document'))}><span className="lg-btn-t"><span>Request changes</span></span></button>}{nextButton}</div>
 </div></>;
 const scopes=part??step.scopes,hold=approveHold({current:p.current,withdrawn:p.withdrawn,held:p.held,offline:p.offline,busy:p.busy,reasons:p.reasons,loaded:p.loaded,needsWatched:p.needsWatched,watched:p.watched,needsHeard:p.needsHeard,heard:p.heard,criteria:scopes.length});
 const request=()=>{const at=media==='timed'?p.mediaTime?.():null;p.onComposer(at!==null&&at!==undefined?placeSpot(composer,{start_ms:at,end_ms:at}):openComposer(composer,media==='document'));};
 const binds=(said:string)=>p.assembly?'Bind and '+said.charAt(0).toLowerCase()+said.slice(1):said;
 const ready=approveLive(hold,armed),words=binds(approveWords(p.mode,p.closes,part?{count:part.length,of:step.scopes.length}:null,p.option?.letter));
 return <>{follow}<div className={'lg-bar lg-glass lg-over-media'+(part?' is-composing':'')} role="group" aria-label="Your decision">
  {/* A version a session sent back on his word in chat is said as that. Only his own request for changes is said as something he did here. */}
  {p.sentBack&&<p className="lg-bar-status" role="status"><Mark look="changes_requested"/><span>{p.relayed?'v'+version.number+' was sent back on your word in chat':'You sent v'+version.number+' back'}</span></p>}
  {delivery}
  {p.underGate&&<p className="lg-bar-line lg-rv-barcare" role="note"><Glyph name="caution"/><span>{p.underGate}</span></p>}
  {p.caution&&<p className="lg-bar-line lg-rv-barcare" role="note"><Glyph name="caution"/><span>{p.caution}</span></p>}
  {p.option&&<p className="lg-bar-line"><b>{p.option.words}</b>{p.opens&&<><Glyph name="arrow"/><span>approving opens <b>{p.opens.label}{p.opens.quote?' · '+p.opens.quote:''}</b></span></>}{p.cap&&<span className="lg-rv-barcap">{p.cap}</span>}</p>}
  {!p.option&&(p.cost||p.opens||p.cap)&&<p className="lg-bar-line">{p.cost&&<><span className="lg-only-desk">{p.thing} </span><span className="lg-only-phone">Cost </span><b>{p.cost}</b></>}{p.cost&&p.opens&&<Glyph name="arrow"/>}{p.opens&&<span>approving opens <b>{p.opens.label}{p.opens.quote?' · '+p.opens.quote:''}</b></span>}{p.cap&&<span className="lg-rv-barcap">{p.cap}</span>}</p>}
  {part&&<p className="lg-bar-line">Approve only what you tick. The rest of this step stays open.</p>}
  {part&&<div className="lg-ticks lg-rv-criteria" role="group" aria-label="Approve only what you tick">{step.scopes.map(scope=><Tick key={scope} label={scope.replaceAll('_',' ')} on={part.includes(scope)} set={on=>setPart(on?[...part,scope]:part.filter(s=>s!==scope))}/>)}</div>}
  {p.assembly&&<div className="lg-rv-assembly" role="group" aria-label="Assembly sent with this file"><p className="lg-bar-line"><b>Assembly sent with this file</b>{' '}<span>{p.assembly.words}</span></p><details className="lg-rv-assemblyitems"><summary>See items</summary><ol>{p.assembly.items.map((item,i)=><li key={i}>{item}</li>)}</ol></details><button type="button" className="lg-btn" disabled={blocked||p.withdrawn} onClick={p.assembly.onConfirm}><span className="lg-btn-t"><span>Confirm assembly</span></span></button></div>}
  {(p.needsWatched||p.needsHeard)&&<div className="lg-ticks" role="group" aria-label={p.needsWatched&&p.needsHeard?'Two ticks only you can make':'A tick only you can make'}>{p.needsWatched&&<Tick label="Watched the whole thing" on={p.watched} set={p.onWatched} disabled={!p.loaded}/>}{p.needsHeard&&<Tick label="Heard the sound" on={p.heard} set={p.onHeard} disabled={!p.loaded}/>}</div>}
  <div className="lg-bar-row">{mapButton}
   <button type="button" className="lg-btn lg-btn--stack" disabled={blocked||p.withdrawn} onClick={request}><span className="lg-btn-t"><span>Request changes</span>{media!=='document'&&<span className="lg-btn-2">{media==='image'?'tap the picture to pin':'pins this moment'+(moment!==null?' · '+clock(moment):'')}</span>}</span></button>
   <button type="button" className="lg-btn lg-btn--primary" aria-disabled={hold?true:undefined} data-armed={!hold&&!armed?'false':undefined} aria-label={words+(hold?'. Not ready: '+hold:'')} onClick={()=>{if(ready)p.onApprove(scopes);}}><span className="lg-btn-t"><span>{binds(approveWords(p.mode,0,null,p.option?.letter))}</span>{(hold||part||p.closes>0)&&<span className="lg-btn-2">{[part?part.length+' of '+step.scopes.length:'',hold||(p.closes>0?words.slice(words.indexOf(' and close ')+1):'')].filter(Boolean).join(' · ')}</span>}</span></button></div>
 </div></>;
}
