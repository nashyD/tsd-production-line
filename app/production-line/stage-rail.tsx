'use client';
// A thumbnail in the bar is the private file itself, read from this Site's own file route.
/* eslint-disable @next/next/no-img-element */
import {APP_NAME} from '../../lib/brand';
import {Fragment,useEffect,useRef,useState,type ReactNode} from 'react';
import './rail.css';
import {gateFor,readGate,railFor,plainText,type GateStep,type Rail,type RailCell,type RailLook} from '../../lib/production-line/gate';
import {shownAmount,microOf} from '../../lib/production-line/spend';
import {relayedStanding} from '../../lib/production-line/model';

// The bar across the top of a commercial: Script, Scene, Voice and Animatic, one column per shot with its reference over its clip,
// then Music, End card and Final. It is drawn from the gate's own reading of each step, so the bar and a session's spend check can
// never disagree about what is open. It records nothing and decides nothing.
// relayed: the steps whose current version stands sent back by a session alone, on his word in its chat, also after he approved some of its criteria himself.
// Present only while there is one, so a view with none is the view it always was.
export type RailView={rail:Rail;opens:Record<string,string>;relayed?:string[];awaiting?:string[]};
const settledStep=(s?:GateStep)=>!!s&&(s.state==='skipped'||(s.state==='approved'&&!(s.role==='clip'&&s.tier==='draft')));
const AFTER:Record<string,string>={script:'the script',scene:'the scene',voice:'the voice proof',animatic:'the animatic',music:'the music',endcard:'the end card'};
// Null when the gate cannot be read for this line, for example a clip version saved before each version carried its own record.
// The page then keeps the earlier progress bar, which needs no gate.
export function railOf(data:unknown):RailView|null{
 try{
  const s=(data&&typeof data==='object'?data:{}) as {line?:{shots?:unknown};server_time?:unknown},shots=(Array.isArray(s.line?.shots)?s.line.shots:[]).filter((x):x is {id:string;title:string}=>!!x&&typeof x.id==='string'&&typeof x.title==='string');
  const gate=gateFor(data,typeof s.server_time==='string'?s.server_time:'1970-01-01T00:00:00.000Z');if(!readGate(gate))return null;
  const by=new Map(gate.steps.map(step=>[step.id,step])),number=new Map(shots.map((shot,i)=>[shot.id,i+1])),opens:Record<string,string>={};
  // A locked step names the first thing that has to be settled before it opens.
  // At the draft cut a clip is settled by its approved 480p draft.
  for(const step of gate.steps){const first=step.depends_on.map(id=>by.get(id)).find(dep=>!settledStep(dep)&&!(step.role==='draft_cut'&&dep?.role==='clip'&&(dep.state==='approved'||!!dep.approved_draft_sha256)));if(first)opens[step.id]='Opens after '+(AFTER[first.id]||(first.role==='reference'?(first.shot_id===step.shot_id?'its reference':'the shot '+(number.get(first.shot_id||'')||'')+' reference'):first.role==='clip'?'the shot '+(number.get(first.shot_id||'')||'')+(step.role==='draft_cut'?' 480p draft':' clip'):plainText(first.title,60)));
   // On Frames a still opens on its own shot's 3D frame, which is no input of it.
   else if(step.role==='reference'&&step.shot_id&&!settledStep(by.get(step.shot_id+':frame'))&&by.has(step.shot_id+':frame'))opens[step.id]='Opens after its 3D frame';}
  // The rail is the rules' own, read with the gate's marks: a version he sent back with a pin is drawn as changes requested, and a step he marked as not reviewed
  // here is never the producer's move, since a session's file is refused there until he withdraws the mark or puts up a version himself.
  const rail=railFor(gate.steps,shots,gate.marks),relayed=gate.steps.filter(step=>!!relayedStanding(step.decisions)).map(step=>step.id);
  return {rail,opens,awaiting:gate.steps.filter(step=>step.awaiting_decision).map(step=>step.id),...(relayed.length?{relayed}:{})};
 }catch{return null;}
}
// The words and the mark for each look. A filled green disc with a tick is his approval of a finished file and nothing else:
// a draft he approved is an outline, and a step he marked as not reviewed here is a dashed amber ring.
export const LOOK:Record<RailLook,{mark:string;words:string}>={locked:{mark:'is-locked',words:'Locked'},with_producer:{mark:'is-producer',words:'With the producer'},waiting_on_you:{mark:'is-waiting',words:'Waiting on you'},changes_requested:{mark:'is-changes',words:'Changes requested'},draft_approved:{mark:'is-draft',words:'Draft approved'},approved:{mark:'is-complete',words:'Approved'},not_reviewed_here:{mark:'is-skipped',words:'Not reviewed here'},blocked:{mark:'is-blocked',words:'Blocked'}};
const MOVE:Record<RailCell['whose_move'],string>={owner:'your move',producer:'the producer’s move',nobody:''};
// The look a cell is drawn with. A step that is held only by something he settles himself, such as his own must-fix notes on an earlier
// version, is waiting on him, and is drawn and counted that way. The gate gives him a blocked cell only when everything above it is settled,
// so blocked is kept for a step that waits on somebody else or on a step above it.
export const shownLook=(cell:Pick<RailCell,'look'|'whose_move'>):RailLook=>cell.look==='blocked'&&cell.whose_move==='owner'?'waiting_on_you':cell.look;
// What a cell says to a screen reader and in the line map: its look, whose move it is where the look does not already say so, and whether the file was made before the loop.
function lookWords(cell:RailCell):string{
 const look=shownLook(cell),said=LOOK[look]?.words||'Locked',move=look==='blocked'||look==='changes_requested'||look==='draft_approved'?MOVE[cell.whose_move]:'';
 return said+(move?' · '+move:'')+(cell.historic?' · made before the loop':'');
}
// A SHOT CARD stands on a shot's Reference step. Take 3s name it on the cell where they know of one, and the page may hand in its own reading of the commercial's
// record for a cell they left bare. A card that waits on him is his move, also while the step is still locked: every card can be cleared before a credit is spent.
export type CardWord='waiting'|'sent_back'|'to_come';
export const CARD_WORDS:Record<CardWord,string>={waiting:'Card waiting on you',sent_back:'Card sent back',to_come:'With the session · card to come'};
export const cardOn=(cell:Pick<RailCell,'id'>|null|undefined,cards:Record<string,CardWord>={}):CardWord|null=>{const said=(cell as {card?:unknown}|null|undefined)?.card,word=said==='waiting'||said==='sent_back'||said==='to_come'?said:cell&&Object.prototype.hasOwnProperty.call(cards,cell.id)?cards[cell.id]:null;return word||null;};
// A hold stops sessions placing files at a step. A step the gate reads as held says so in its own words; the mark and the look beneath never change.
const HELD=' · on hold';
export const cellWords=(cell:RailCell):string=>lookWords(cell)+(cell.held===true?HELD:'');
const LABEL:Record<string,string>={script:'Script',scene:'Scene',voice:'Voice',animatic:'Animatic',music:'Music',endcard:'End card',draft_cut:'Draft cut',final:'Final'};
export const cellLabel=(cell:Pick<RailCell,'id'|'title'>)=>LABEL[cell.id]||plainText(cell.title,40);
// A shot is done when its reference and its clip are both approved as finished files. A draft he approved is never counted.
export const shotDone=(shot:Rail['shots'][number])=>{const cells=[shot.reference,shot.clip].filter((c):c is RailCell=>!!c);return cells.length>0&&cells.every(c=>c.look==='approved');};
function shotWords(shot:Rail['shots'][number],opens:Record<string,string>,cards:Record<string,CardWord>={},relayed:readonly string[]=[]):{words:string;yours:boolean}{
 if(shotDone(shot))return {words:'Approved',yours:false};
 const card=cardOn(shot.reference,cards);if(card==='waiting'||(card&&shot.reference&&['locked','with_producer'].includes(shot.reference.look)))return {words:CARD_WORDS[card],yours:card==='waiting'};
 const at=shot.reference&&shot.reference.look!=='approved'&&shot.reference.look!=='not_reviewed_here'?shot.reference:shot.clip||shot.reference;if(!at)return {words:'No step',yours:false};
 const what=at.role==='clip'?'Clip':'Reference',low=what.toLowerCase(),yours=at.whose_move==='owner',look=shownLook(at);
 const words=look==='waiting_on_you'?what+' waiting on you':look==='with_producer'?what+' with the producer':look==='changes_requested'?(relayed.includes(at.id)?what+' sent back on your word in chat':'You sent the '+low+' back'):look==='draft_approved'?'Draft approved. Final to come.':look==='locked'?opens[at.id]||what+' locked':look==='blocked'?what+' blocked'+(MOVE[at.whose_move]?' · '+MOVE[at.whose_move]:''):lookWords(at);
 return {words:words+(at.historic?' · made before the loop':''),yours};
}
// The next step that waits on him after the one on screen, in the order of the bar, going round once.
export function nextWaiting(rail:Rail|null|undefined,fromId?:string):RailCell|null{
 if(!rail)return null;const waiting=rail.cells.filter(c=>c.whose_move==='owner'&&c.id!==fromId);if(!waiting.length)return null;
 const at=rail.cells.findIndex(c=>c.id===fromId);return waiting.find(c=>rail.cells.indexOf(c)>at)||waiting[0];
}
// The browser tab says how many steps wait on him, so a tab left open still tells him.
export const tabTitle=(waiting:number,commercial:string)=>(waiting>0?'('+waiting+') ':'')+commercial+' · '+APP_NAME;
export const waitingWords=(count:number)=>count>0?count+' waiting':'Nothing waiting';

// THE BAR OF RELEASE 19. The stages as labelled segments, each with a count in words and a thin fill; one line of plain figures; and the shots of the
// stage he is in as tiles with their real frames. It is drawn from two values the page hands in, the bar and the figures. Each is read here field by
// field. A part that is missing or cannot be read draws nothing: no count is assumed, and no amount is shown in place of one that is unknown.
export type BarSegment={key:string;label:string;step_ids:string[];total:number|null;approved:number|null;waiting:number;with_session:number;sent_back:number;not_made:number;locked:number;skipped:number;words:string;your_move:boolean;first_step:string};
// state is how the rules sort the step. held is worked out by the reader: the rules say a hold at the end of state_words, and the page may hand in its own.
export type BarTile={shot_id:string;name:string;step_id:string;state?:string;state_words:string;look:string;version_id:string|null;asset_id:string|null;mime:string|null;held?:boolean};
export type Bar={segments:BarSegment[];tiles:{frames:BarTile[];stills:BarTile[];drafts:BarTile[];finals:BarTile[]}};
type Money={amount_minor:number;scale:number;unit?:string};
// step_id on next_opens names the step whose approval it is about. The bar reads it when it is there and is careful when it is absent: see nextWords.
export type Figures={credits:{spent?:Money;kept?:Money;sent_back?:Money;at_risk?:Money}|null;first_pass:{key:string;decided:number;approved_first:number}[];next_opens:{label:string;cost:Money|null;step_id?:string}|null};
type Obj=Record<string,unknown>;type TileKey=keyof Bar['tiles'];
const TILE_KEYS:readonly TileKey[]=['frames','stills','drafts','finals'],isTileKey=(key:string):key is TileKey=>(TILE_KEYS as readonly string[]).includes(key);
const isObj=(v:unknown):v is Obj=>!!v&&typeof v==='object'&&!Array.isArray(v),own=(o:object,key:string)=>Object.prototype.hasOwnProperty.call(o,key);
const count=(v:unknown):number|null=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0?v:null,textOf=(v:unknown,max:number)=>typeof v==='string'?plainText(v,max).trim():'',idOf=(v:unknown)=>typeof v==='string'&&v.length>0&&v.length<=120?v:'';
export function readBar(raw:unknown):Bar|null{
 if(!isObj(raw)||!Array.isArray(raw.segments))return null;const seen=new Set<string>();
 const segments=raw.segments.flatMap((s):BarSegment[]=>{
  if(!isObj(s))return [];const key=textOf(s.key,20),label=textOf(s.label,40),step_ids=(Array.isArray(s.step_ids)?s.step_ids:[]).map(idOf).filter(Boolean),first_step=step_ids.includes(idOf(s.first_step))?idOf(s.first_step):step_ids[0];
  if(!key||!label||!first_step||seen.has(key))return [];seen.add(key);
  return [{key,label,step_ids,total:count(s.total),approved:count(s.approved),waiting:count(s.waiting)||0,with_session:count(s.with_session)||0,sent_back:count(s.sent_back)||0,not_made:count(s.not_made)||0,locked:count(s.locked)||0,skipped:count(s.skipped)||0,words:textOf(s.words,60),your_move:s.your_move===true,first_step}];});
 // A hold the rules wrote at the end of a tile's words is read off them here, so the tile says it once, in the same place as a hold the page hands in.
 const given=isObj(raw.tiles)?raw.tiles:{},row=(v:unknown)=>{const shots=new Set<string>();return (Array.isArray(v)?v:[]).flatMap((t):BarTile[]=>{
  if(!isObj(t))return [];const shot_id=idOf(t.shot_id),step_id=idOf(t.step_id);if(!shot_id||!step_id||shots.has(shot_id))return [];shots.add(shot_id);const said=textOf(t.state_words,60),held=said.endsWith(HELD);
  return [{shot_id,step_id,name:textOf(t.name,120),state:textOf(t.state,20),state_words:held?said.slice(0,-HELD.length).trim():said,look:textOf(t.look,30),version_id:idOf(t.version_id)||null,asset_id:idOf(t.asset_id)||null,mime:textOf(t.mime,120)||null,held}];});};
 return segments.length?{segments,tiles:{frames:row(given.frames),stills:row(given.stills),drafts:row(given.drafts),finals:row(given.finals)}}:null;
}
// The stage he is in. A clip is two stages at one step, its 480p draft and its 1080p final: he is in the later of the two that has a file.
export function stageIn(bar:Bar,stepId:string):BarSegment|null{
 const has=bar.segments.filter(s=>s.step_ids.includes(stepId));if(has.length<2)return has[0]||null;
 return [...has].reverse().find(s=>isTileKey(s.key)&&bar.tiles[s.key].some(t=>t.step_id===stepId&&!!t.version_id))||has[0];
}
// The figures as the line prints them, each as its words and its figure. An amount that is absent or cannot be read is left out. A line that would be
// nothing but zeros is left out whole, because nothing reported yet is a different thing from nothing spent.
const UNIT=/^[A-Z][A-Z0-9_]{1,19}$/,ZERO=BigInt(0),PASSED:Record<string,string>={script:'script',scene:'scene',voice:'voice',animatic:'animatic',frames:'3D frames',stills:'stills',drafts:'drafts',draft_cut:'draft cut',finals:'finals',music:'music',endcard:'end card',final:'final cut'};
// Words somebody else wrote, kept to one short run: what is past the room is cut and the cut is shown.
const short=(v:unknown,max:number)=>{const text=textOf(v,max+1);return text.length>max?text.slice(0,max-1).trimEnd()+'…':text;};
export function figureWords(raw:unknown):{spend:[string,string][];first:[string,string][];next:string;opens:string;step:string}{
 const f=isObj(raw)?raw:{},c=isObj(f.credits)?f.credits:{},known=([['Spent',c.spent],['kept',c.kept],['sent back',c.sent_back],['at risk',c.at_risk]] as [string,unknown][]).filter(([,v])=>isObj(v)&&microOf(v)!==null);
 const spend=known.some(([,v])=>microOf(v)!==ZERO)?known.map(([k,v],i):[string,string]=>[i?k:k[0].toUpperCase()+k.slice(1),shownAmount(v)+(i?'':' HF')]):[];
 // Shot S2a has room for four stages. The stages of many shots come first, since that is where a take he sends back costs the most, and what is printed is in the bar's own order.
 const passed=new Map<string,string>();for(const p of Array.isArray(f.first_pass)?f.first_pass:[]){const key=isObj(p)?textOf(p.key,20):'',decided=isObj(p)?count(p.decided):null,ok=isObj(p)?count(p.approved_first):null;if(own(PASSED,key)&&!passed.has(key)&&decided&&ok!==null&&ok<=decided)passed.set(key,ok+' of '+decided);}
 const room=new Set([...TILE_KEYS.filter(key=>passed.has(key)),...[...passed.keys()].filter(key=>!isTileKey(key))].slice(0,4)),first=Object.keys(PASSED).filter(key=>room.has(key)).map((key):[string,string]=>[PASSED[key],passed.get(key)||'']);
 // What an approval opens is a session's own label when it gave one. It is printed on the line that carries the summed quote and the delivery words, so it is
 // kept to its name: 48 characters, and a tail that reads as a cost of its own is dropped. A title of his with a middle dot in it has no digit after the dot and
 // is printed whole. The card beside the file, headed as the session's own words, keeps the full text.
 const n=isObj(f.next_opens)?f.next_opens:{},label=short(textOf(n.label,400).replace(/(?:^|\s)·\s(?=\d)[\s\S]*$/,''),48),cost=isObj(n.cost)&&microOf(n.cost)!==null?shownAmount(n.cost)+' '+(typeof n.cost.unit==='string'&&UNIT.test(n.cost.unit)?n.cost.unit:'HF'):'';
 const opens=label?label+(cost?' · '+cost:''):'';
 return {spend,first,next:opens?'Next approval opens '+opens:'',opens,step:opens?idOf(n.step_id):''};
}
// What an approval opens is money he is about to let a session spend, so the line never leaves room to pin it on the wrong file. Where the figures
// name the step, the line names it too, or says "this" when it is the step on screen. Where they name none, the plain sentence is printed only while
// one file waits on him: with several waiting, "the next approval" could be taken for any of them, and each opens something of its own.
export function nextWords(fig:{next:string;opens:string;step:string},at:{onScreen:string;waiting:number;name:(stepId:string)=>string}):string{
 if(!fig.opens)return '';if(!fig.step)return at.waiting===1?fig.next:'';
 if(fig.step===at.onScreen)return 'Approving this opens '+fig.opens;const named=at.name(fig.step);return named?'Approving '+named+' opens '+fig.opens:'';
}
const KIND:Record<TileKey,string>={frames:'3D frame',stills:'still',drafts:'480p draft',finals:'1080p final'};
// What a tap on a stage or a tile opens: the step, and the exact file the tile of that stage names for it. A clip is one step that holds two files in turn,
// so the step alone would open whichever is current: the undecided 1080p final, under a Drafts tile that reads "Approved v1". With the version named, the page
// opens the draft itself. A stage with no tiles, and a tile with no file, name no version, and the step opens as it stands.
export function tapOf(bar:Bar,key:string,stepId:string):{step:string;version:string|null}{return {step:stepId,version:(key==='frames'?[...bar.tiles.frames,...bar.tiles.stills]:isTileKey(key)?bar.tiles[key]:[]).find(t=>t.step_id===stepId)?.version_id||null};}
// A strip that scrolls sideways fades at an edge only while more of it lies past that edge. A few pixels past the edge are no reason to dim a whole stage.
const edges=(el:HTMLElement|null)=>{if(!el)return;const over=el.scrollWidth-el.clientWidth,at=el.scrollLeft,more=over<12?'':(at>1?'l':'')+(at<over-1?'r':'');if(el.dataset.more!==more)el.dataset.more=more;};
// A thumbnail is read from this Site's own private file route and from nowhere else.
const ownPath=(url:unknown):url is string=>typeof url==='string'&&/^\/[^/\\]/.test(url);

// The bar and the figures are the rules' own: barFor and lineFigures of lib/production-line/metrics.ts, under the names this file has always exported them by.
// An import and a constant, since the suites that load this file each rewrite its imports themselves and one of them does not rewrite an export that names a file.
import {barFor,lineFigures} from '../../lib/production-line/metrics';
export const barOf=barFor,figuresOf=lineFigures;

const stroke={fill:'none',stroke:'currentColor',strokeWidth:2,strokeLinecap:'round' as const,strokeLinejoin:'round' as const};
const GLYPH:Record<string,ReactNode>={
 chevron:<path d="M6 9l6 6 6-6"/>,next:<path d="M9 6l6 6-6 6"/>,arrow:<path d="M5 12h14M13 6l6 6-6 6"/>,list:<><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor" stroke="none"/></>,
 close:<path d="M6 6l12 12M18 6L6 18"/>,layers:<><path d="M12 3l9 5-9 5-9-5 9-5z"/><path d="M3 13l9 5 9-5"/></>,check:<path d="M12 3l9 9-9 9-9-9z"/>,quote:<path d="M5 17c2 0 4-1.6 4-5V7H4v5h3M15 17c2 0 4-1.6 4-5V7h-5v5h3"/>,
 caution:<><path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/></>,clock:<><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,tools:<><path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/></>,
 note:<path d="M5 5h14v10H10l-5 4z"/>,history:<><path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5"/><path d="M4 4v4.5h4.5M12 8v4.5l3 1.8"/></>,plus:<path d="M12 5v14M5 12h14"/>,lock:<><rect x="6.6" y="10.8" width="10.8" height="8.6" rx="2.5"/><path d="M9 10.8V8.7a3 3 0 0 1 6 0v2.1"/></>,
 hold:<><circle cx="12" cy="12" r="9"/><path d="M10 8.6v6.8M14 8.6v6.8"/></>,minus:<path d="M5 12h14"/>,
};
// A request the server turned down, said in its own sentence beside the control that sent it. Nothing was saved, and he carries on.
export function Refusal({said}:{said:string}){return said?<p className="lg-rv-errors lg-rv-refused" role="alert"><b>Not saved.</b> {said}</p>:null;}
// The Lesson toggle of a line he is typing, and the line that says how far a kept lesson reaches. Shared by a file's request for changes and a card's.
export function LessonToggle({on,disabled,onToggle}:{on:boolean;disabled?:boolean;onToggle:(on:boolean)=>void}){
 return <button type="button" className={'lg-chip lg-rv-lessontoggle'+(on?' is-on':'')} aria-pressed={on} disabled={disabled} title="Keep this line as a standing lesson" onClick={()=>onToggle(!on)}>Lesson</button>;
}
export function LessonScope({scope,onScope}:{scope:'all'|'this';onScope:(scope:'all'|'this')=>void}){
 return <span className="lg-rv-lessonscope">{scope==='all'?'Kept as a lesson for every commercial':'Kept as a lesson for this commercial only'}<button type="button" className="lg-link" onClick={()=>onScope(scope==='all'?'this':'all')}>{scope==='all'?'This commercial only':'Every commercial'}</button></span>;
}
export function Glyph({name,size,className}:{name:string;size?:number;className?:string}){return <svg className={'lg-icon'+(className?' '+className:'')} style={size?{width:size,height:size}:undefined} viewBox="0 0 24 24" {...stroke} aria-hidden="true">{GLYPH[name]||null}</svg>;}
const MARKS:Record<string,ReactNode>={
 'is-locked':<><rect x="6.6" y="10.8" width="10.8" height="8.6" rx="2.5" fill="none" stroke="var(--lg-quiet)" strokeWidth="2"/><path d="M9 10.8V8.7a3 3 0 0 1 6 0v2.1" fill="none" stroke="var(--lg-quiet)" strokeWidth="2" strokeLinecap="round"/></>,
 'is-producer':<><circle cx="12" cy="12" r="9.4" fill="none" stroke="var(--lg-quiet)" strokeWidth="2"/><circle cx="7.7" cy="12" r="1.45" fill="var(--lg-quiet)"/><circle cx="12" cy="12" r="1.45" fill="var(--lg-quiet)"/><circle cx="16.3" cy="12" r="1.45" fill="var(--lg-quiet)"/></>,
 'is-waiting':<><circle cx="12" cy="12" r="10.5" fill="var(--lg-you)"/><circle cx="12" cy="12" r="3.7" fill="var(--lg-you-ink)"/></>,
 'is-changes':<><circle cx="12" cy="12" r="9.4" fill="none" stroke="var(--lg-back)" strokeWidth="2.2"/><path d="M8.3 10h5.2a2.9 2.9 0 0 1 0 5.8h-3.1M10.7 7.5L8.2 10l2.5 2.5" fill="none" stroke="var(--lg-back)" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round"/></>,
 'is-draft':<><circle cx="12" cy="12" r="9.4" fill="none" stroke="var(--lg-ok)" strokeWidth="2.2"/><path d="M7.8 12.4l2.9 2.9 5.6-6" fill="none" stroke="var(--lg-ok)" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round"/></>,
 'is-complete':<><circle cx="12" cy="12" r="10.5" fill="var(--lg-ok)"/><path d="M7.4 12.5l3.1 3.1 6.2-6.7" fill="none" stroke="var(--lg-ok-ink)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></>,
 'is-skipped':<><circle cx="12" cy="12" r="9.4" fill="none" stroke="var(--lg-care)" strokeWidth="2" strokeDasharray="3.7 3.1"/><path d="M8 12h8" fill="none" stroke="var(--lg-care)" strokeWidth="2.4" strokeLinecap="round"/></>,
 // Blocked is not one of the seven marks in the design system. It is drawn as a caution: an amber triangle, never a tick and never the waiting disc.
 'is-blocked':<><path d="M12 3.6l9.2 16H2.8z" fill="none" stroke="var(--lg-care)" strokeWidth="2.1" strokeLinejoin="round"/><path d="M12 9.6v4.6" fill="none" stroke="var(--lg-care)" strokeWidth="2.3" strokeLinecap="round"/><circle cx="12" cy="17" r="1.25" fill="var(--lg-care)"/></>,
};
// In a shot lane a locked step is a small dot, so a long line of locked shots stays quiet. A named stage keeps the padlock.
export function MarkArt({look,lane=false}:{look:RailLook;lane?:boolean}){return <svg viewBox="0 0 24 24" aria-hidden="true">{lane&&look==='locked'?<circle cx="12" cy="12" r="3.4" fill="var(--lg-quiet)"/>:MARKS[LOOK[look]?.mark||'is-locked']}</svg>;}
export function Mark({look,size}:{look:RailLook;size?:'sm'|'lg'}){return <span className={'lg-mark '+(LOOK[look]?.mark||'is-locked')+(size?' lg-mark--'+size:'')} aria-hidden="true"><MarkArt look={look}/></span>;}

// The same glass bar with no stages in it: the commercial on the left, the tools on the right, and whatever the page puts between them.
// It is what a commercial shows at evidence intake, where a tag says review is not open, and while its gate cannot be read, where the earlier progress bar is drawn in the middle.
export function RailFrame({id,side,children}:{id?:ReactNode;side?:ReactNode;children?:ReactNode}){return <header className="lg-top"><nav className="lg-rail lg-glass lg-over-media lg-rv-plain" aria-label="Production stages"><div className="lg-rail-id">{id}</div><div className="lg-rail-line">{children}</div><div className="lg-rail-side">{side}</div></nav></header>;}
// A row of the line map that leads somewhere other than a step: going through the waiting stills, or the hold control.
export type MapShortcut={icon:string;label:string;detail:string;at:'top'|'foot';onGo:()=>void};
// onSelect: a move to a step. versionId is the exact file a tile named, when the tap was on a tile or a stage of tiles.
// onWaiting: what the waiting pill opens, when the page wants more than a plain move to that step.
// bar and figures: what barFor and lineFigures of lib/production-line/metrics.ts return. fileUrl: the page's own private address of a stored file, for thumbnails.
// delivery: where his last decision has got to, as one ready line. It is drawn as plain words and is no live region: the line carries a time that moves, and the
// decision bar is where a decision that was not delivered is announced. With no bar that can be read the rail draws as it did before this release.
// cards: the page's own reading of each shot's card, by Reference step. asks: the questions from sessions that are open, which wait on him like a file does.
// nextId: the step the waiting pill opens, where the page knows of something that waits and the rail does not.
// onBoard: what the Frames stage's own button opens, the whole strip of 3D frames and stills, on a commercial moved to Frames.
type RailProps={onBoard?:()=>void;view:RailView;selectedId?:string;sourceView?:boolean;test?:boolean;delivered?:boolean;commercial:string;mapOpen:boolean;onMap:(open:boolean)=>void;onSelect:(id:string,versionId?:string|null)=>void;onWaiting?:(id:string)=>void;onTools?:()=>void;shortcuts?:MapShortcut[];held?:Record<string,string>;home?:string;id?:ReactNode;side?:ReactNode;bar?:unknown;figures?:unknown;fileUrl?:(assetId:string)=>string|null|undefined;delivery?:string|null;cards?:Record<string,CardWord>;asks?:number;nextId?:string};
// A hold is drawn as a small pause over the step's own mark and said in words. The page may hand in the holds it has read as well; a step is said to be on hold once.
// test: the synthetic test workspace. It says so where the waiting count would be, because nothing in it waits on a real decision. delivered: a delivered
// commercial (release H), which says so in the same place: nothing in it waits on him, and no stage or still is his move.
export default function StageRail({onBoard,view,selectedId,sourceView=false,test=false,delivered=false,commercial,mapOpen,onMap,onSelect,onWaiting,onTools,shortcuts=[],held={},home,id,side,bar,figures,fileUrl,delivery,cards={},asks=0,nextId}:RailProps){
 const {rail,opens,relayed}=view,sheet=useRef<HTMLDialogElement|null>(null),line=useRef<HTMLDivElement|null>(null),strip=useRef<HTMLDivElement|null>(null),whole=useRef<HTMLButtonElement|null>(null);
 const segs=useRef<HTMLDivElement|null>(null),tiles=useRef<HTMLDivElement|null>(null),[gone,setGone]=useState<Record<string,true>>({}),[picked,setPicked]=useState<{key:string;step:string}|null>(null);
 // The stage he is in is worked out from the step on screen. A clip sits in two stages, so the one he tapped his way in by is kept for as long as that step is on screen.
 const drawn=readBar(bar),stage=drawn&&selectedId?(picked&&picked.step===selectedId?drawn.segments.find(s=>s.key===picked.key&&s.step_ids.includes(selectedId)):undefined)||stageIn(drawn,selectedId):null,tileRow=drawn&&stage&&isTileKey(stage.key)?drawn.tiles[stage.key]:[],stageKey=stage?stage.key:'',stages=drawn?drawn.segments.length:0,tileCount=tileRow.length;
 // A cell is his move when the rules say so, or when its shot card waits on him. An open question from a session waits on him as well, and is counted with them.
 const card=(c:RailCell|null)=>cardOn(c,cards),yours=(c:RailCell)=>c.whose_move==='owner'||card(c)==='waiting',lookOf=(c:RailCell):RailLook=>card(c)==='waiting'?'waiting_on_you':shownLook(c);
 const viewed=(cell:RailCell|null)=>!sourceView&&!!cell&&cell.id===selectedId,done=rail.shots.filter(shotDone).length,waiting=rail.cells.filter(yours).length+Math.max(0,asks);
 const shotCells=rail.shots.flatMap(s=>[s.reference,s.clip].filter((c):c is RailCell=>!!c)),shotsWaiting=shotCells.filter(yours).length;
 // The folded cell shows the most pressing look among the shots.
 const folded:RailLook=shotsWaiting?'waiting_on_you':rail.shots.length&&done===rail.shots.length?'approved':(['changes_requested','blocked','with_producer','draft_approved'] as RailLook[]).find(look=>shotCells.some(c=>lookOf(c)===look))||'locked';
 const tally=done+' of '+rail.shots.length,long=rail.shots.length>12;
 // Shot S2a map opens on the row he is on.
 useEffect(()=>{const el=sheet.current;if(!el)return;if(mapOpen&&!el.open){try{el.showModal();}catch{el.setAttribute('open','');}el.querySelector<HTMLElement>('.is-viewed')?.scrollIntoView({block:'center'});}else if(!mapOpen&&el.open)el.close();},[mapOpen]);
 // Where the whole stage row is one button (a phone, a narrow window), the cells beneath it are taken out of the tab order.
 useEffect(()=>{const el=line.current,one=whole.current;if(!el||!one)return;const set=()=>{el.inert=getComputedStyle(one).display!=='none';};set();window.addEventListener('resize',set);return()=>window.removeEventListener('resize',set);},[]);
 // A long strip opens on the step on screen, or on the first shot that waits on him.
 useEffect(()=>{const el=strip.current,at=el?.querySelector<HTMLElement>('.is-viewed')||el?.querySelector<HTMLElement>('.is-waiting');const column=at?.closest<HTMLElement>('.lg-shot');if(el&&column&&el.scrollWidth>el.clientWidth)el.scrollLeft=column.offsetLeft-el.clientWidth/2;},[selectedId,rail.shots.length]);
 // The strip of stages and the strip of shots each open on where he is, or failing that on the first thing that waits on him. A narrow strip centres it.
 // A wide one moves only when it is out of view, so a strip that already shows it stays where he left it.
 useEffect(()=>{for(const el of [segs.current,tiles.current]){
  const at=el?.querySelector<HTMLElement>('[aria-current]')||el?.querySelector<HTMLElement>('.is-yours,.is-waiting');
  if(el&&at&&el.scrollWidth>el.clientWidth&&(el.clientWidth<700||at.offsetLeft<el.scrollLeft||at.offsetLeft+at.offsetWidth>el.scrollLeft+el.clientWidth))el.scrollLeft=at.offsetLeft-(el.clientWidth-at.offsetWidth)/2;
  edges(el);}},[selectedId,stageKey,stages,tileCount]);
 useEffect(()=>{const both=()=>{edges(segs.current);edges(tiles.current);};window.addEventListener('resize',both);return()=>window.removeEventListener('resize',both);},[]);
 // A card that waits on him is what the cell says, whatever the step beneath reads. A card sent back or still to come is said where the step has nothing of its own to say.
 const carded=(c:RailCell)=>{const word=card(c);return word==='waiting'||(word&&['locked','with_producer'].includes(c.look))?CARD_WORDS[word]:'';};
 const go=(cellId:string,versionId?:string|null)=>{onMap(false);onSelect(cellId,versionId);},onHold=(c:RailCell|null)=>!!c&&(c.held===true||Object.prototype.hasOwnProperty.call(held,c.id)),said=(c:RailCell)=>(carded(c)||lookWords(c))+(onHold(c)?HELD:'');
 const cell=(c:RailCell)=><button type="button" key={c.id} className={'lg-cell '+LOOK[lookOf(c)].mark+(viewed(c)?' is-viewed':'')+(onHold(c)?' is-held':'')} aria-label={cellLabel(c)+': '+said(c)} aria-current={viewed(c)?'step':undefined} title={plainText(c.title,120)} onClick={()=>go(c.id)}><Mark look={lookOf(c)}/><span className="lg-cell-l">{c.id==='endcard'?<>End<span className="lg-cell-x"> card</span></>:cellLabel(c)}</span></button>;
 const pip=(c:RailCell|null,n:number,what:string,lane=false)=>c?<button type="button" className={'lg-mark '+LOOK[lookOf(c)].mark+(viewed(c)?' is-viewed':'')+(onHold(c)?' is-held':'')} aria-label={'Shot '+n+' '+what+': '+said(c)} aria-current={viewed(c)?'step':undefined} title={plainText(c.title,120)} onClick={()=>go(c.id)}><MarkArt look={lookOf(c)} lane={lane}/></button>:<span className="lg-mark" aria-hidden="true"/>;
 const row=(c:RailCell)=><button type="button" key={c.id} className={'lg-map-row'+(viewed(c)?' is-viewed':'')+(onHold(c)?' is-held':'')} aria-current={viewed(c)?'step':undefined} onClick={()=>go(c.id)}><Mark look={lookOf(c)}/><span className="lg-map-n">{cellLabel(c)}</span><span className={'lg-map-s'+(yours(c)?' is-yours':'')}>{c.look==='locked'&&opens[c.id]&&!carded(c)?opens[c.id]+(onHold(c)?HELD:''):said(c)}</span></button>;
 const shortcut=(s:MapShortcut)=><button type="button" key={s.label} className="lg-map-row lg-rv-shortcut" onClick={()=>{onMap(false);s.onGo();}}><Glyph name={s.icon}/><span className="lg-map-n">{s.label}</span><span className="lg-map-s">{s.detail}</span></button>;
 const openMap='Open the line map. '+waitingWords(waiting)+(waiting?' on you':'')+(rail.shots.length?'. Shots: '+tally+' done':'');
 const idPart=<>{id}{test?<span className="lg-tag is-care">Test workspace<span className="lg-only-desk"> · no commercial approvals</span></span>:delivered?<span className="lg-tag">Delivered<span className="lg-only-desk"> · read only</span></span>:<button type="button" className={'lg-waitpill'+(waiting?'':' is-zero')} disabled={!waiting} aria-label={waiting?waiting+' waiting on you in this commercial. Open the next one':'Nothing is waiting on you in this commercial'} onClick={()=>{const next=nextId||(nextWaiting(rail,selectedId)||rail.cells.find(c=>c.whose_move==='owner'))?.id;if(next){onMap(false);(onWaiting||onSelect)(next);}}}>{waitingWords(waiting)}</button>}</>;
 const map=<dialog ref={sheet} className="lg-sheet lg-glass lg-glass--sheet" aria-label="Line map" onClose={()=>onMap(false)} onClick={e=>{if(e.target===e.currentTarget)onMap(false);}}>
   <div className="lg-sheet-head"><h2 className="lg-sheet-title">{commercial}</h2><span className={'lg-waitpill'+(waiting?'':' is-zero')}>{waitingWords(waiting)}</span></div>
   <div className="lg-sheet-body">
    {shortcuts.filter(s=>s.at==='top').map(shortcut)}
    {rail.lead.map(row)}
    {rail.shots.length>0&&<><div className="lg-map-k"><span>Shots · {tally} done</span><span>Ref</span><span>Clip</span></div>
    {rail.shots.map((s,i)=>{const said=shotWords(s,opens,cards,relayed);return <div className={'lg-map-row lg-map-shot'+(viewed(s.reference)||viewed(s.clip)?' is-viewed':'')} key={s.id}><span className="lg-map-no">{i+1}</span><span><span className="lg-map-n">{plainText(s.title,120)}</span><span className={'lg-map-s'+(said.yours?' is-yours':'')}>{said.words+(onHold(s.reference)||onHold(s.clip)?HELD:'')}</span></span>{pip(s.reference,i+1,'reference')}{pip(s.clip,i+1,'clip')}</div>;})}</>}
    {(rail.tail.length>0||rail.other.length>0)&&<div className="lg-map-k"><span>Finish</span></div>}
    {rail.tail.map(row)}{rail.other.map(row)}
    {shortcuts.filter(s=>s.at==='foot').map(shortcut)}
    {onTools&&<button type="button" className="lg-map-row" onClick={()=>{onMap(false);onTools();}}><Glyph name="tools"/><span className="lg-map-n">Tools</span><span className="lg-map-s">Versions, notes, plan</span></button>}
   </div>
   <div className="lg-sheet-foot">{home&&<a className="lg-btn" href={home}>All commercials</a>}<button type="button" className="lg-btn" onClick={()=>onMap(false)}>Close</button></div>
  </dialog>;
 if(drawn){
  const heldId=(stepId:string)=>onHold(rail.cells.find(c=>c.id===stepId)||null)||own(held,stepId),number=new Map(rail.shots.map((shot,i)=>[shot.id,i+1])),opensAt=(stepId:string)=>own(opens,stepId)?opens[stepId]:'';
  // The Stills segment also speaks for shot cards, where the rules' own words do not already. Cards that wait on him at stills with no file to decide make
  // the segment his, and with no file waiting there either the segment says so in the rules' words for it.
  const awaits=view.awaiting||[],cardsAt=(s:BarSegment)=>s.key==='stills'&&!/card/i.test(s.words)?s.step_ids.filter(id=>cardOn({id},cards)==='waiting'&&!awaits.includes(id)):[];
  const seg=(read:BarSegment)=>{
   const carded=cardsAt(read),s:BarSegment=carded.length?{...read,your_move:true,first_step:read.your_move?read.first_step:carded[0],words:read.waiting>0?read.words:carded.length===1?CARD_WORDS.waiting:carded.length+' cards waiting on you'}:read;
   const here=!sourceView&&stageKey===s.key,holds=s.step_ids.filter(heldId).length,one=s.step_ids.length===1,tag=!delivered&&s.your_move&&!/your move/i.test(s.words),why=one&&s.locked===1?opensAt(s.first_step):'',marked=!!s.total&&s.skipped===s.total;
   const spoken=s.label+': '+(s.words||'No count on record')+(tag?'. Your move':'')+(!delivered&&s.your_move&&!one&&s.waiting>0?', '+s.waiting+' waiting on you':'')+(!s.your_move&&s.with_session>0&&!/session|making/i.test(s.words)?'. The session’s move':'')+(why?'. '+why:'')+(holds?', '+(one?'on hold':holds+' on hold'):'');
   return <button type="button" key={s.key} className={'lg-seg'+(s.your_move?' is-yours':'')+(marked?' is-skipped':s.total&&s.locked===s.total?' is-locked':'')+(here?' is-viewed':'')+(holds?' is-held':'')} aria-label={spoken} aria-current={here?(one?'step':'true'):undefined} title={why||undefined} onClick={()=>{setPicked({key:s.key,step:s.first_step});const to=tapOf(drawn,s.key,s.first_step);go(to.step,to.version);}}>
    <span className="lg-seg-t">{s.label}{tag&&<span className="lg-seg-y"> · your move</span>}</span><span className="lg-seg-w">{s.words}{holds>0&&<span className="lg-seg-h">{one?HELD:' · '+holds+' on hold'}</span>}</span>
    {!!s.total&&s.approved!==null&&<span className="lg-seg-fill" aria-hidden="true">{s.approved>0&&!marked&&<i style={{width:Math.min(100,Math.round(1000*s.approved/s.total)/10)+'%'}}/>}</span>}
   </button>;
  };
  // A still is its own picture. A clip is drawn as its shot's reference still under a play glyph. A tile with no file, or whose file will not load, is a quiet empty frame.
  // The pictures are asked for at low priority, so the file he is deciding on is never kept waiting by its neighbours' thumbnails.
  const picture=(t:BarTile):{src:string;asset:string}|null=>{
   const from=t.mime?.startsWith('image/')?t:t.mime?.startsWith('video/')?drawn.tiles.stills.find(x=>x.shot_id===t.shot_id&&!!x.mime?.startsWith('image/')):undefined,asset=from?.asset_id||'';if(!asset||own(gone,asset)||!fileUrl)return null;
   let src:unknown=null;try{src=fileUrl(asset);}catch{src=null;}return ownPath(src)?{src,asset}:null;
  };
  // as: the stage the tile belongs to. At Frames a shot's 3D frame and its still stand together, each saying what it is.
  const tile=(t:BarTile,i:number,as:string=stageKey)=>{
   // A still's tile also speaks for its shot's card, where the rules' own words do not already: a card that waits on him makes the tile his.
   const word=as==='stills'&&!/card/i.test(t.state_words)?cardOn({id:t.step_id},cards):null,told=word==='waiting'||(word&&!t.version_id)?CARD_WORDS[word]:'',state_words=delivered&&(t.state==='waiting'||word==='waiting')?'Not decided':told||t.state_words;
   const here=!sourceView&&t.step_id===selectedId,hold=t.held===true||heldId(t.step_id),look=word==='waiting'?'waiting_on_you' as RailLook:own(LOOK,t.look)?t.look as RailLook:null,yours=t.state==='waiting'||look==='waiting_on_you',pic=picture(t),n=number.get(t.shot_id)||i+1,why=!told&&t.look==='locked'&&as!=='finals'?opensAt(t.step_id):'';
   return <button type="button" key={t.shot_id} className={'lg-tile'+(look?' '+LOOK[look].mark:'')+(yours?' is-yours':'')+(pic?'':' is-empty')+(here?' is-viewed':'')+(hold?' is-held':'')} aria-label={'Shot '+n+' '+(isTileKey(as)?KIND[as]:'step')+(t.name?', '+t.name:'')+': '+(state_words||'No state on record')+(why?'. '+why:'')+(hold?HELD:'')} aria-current={here?'step':undefined} title={why||t.name||undefined} onClick={()=>{setPicked({key:stageKey,step:t.step_id});go(t.step_id,t.version_id);}}>
    <span className={'lg-tile-pic'+(pic?'':' is-none')}>{as==='frames'&&<span className="lg-tile-kind" aria-hidden="true">3D</span>}{pic&&<img src={pic.src} alt="" loading="lazy" decoding="async" fetchPriority="low" draggable={false} onError={()=>setGone(was=>({...was,[pic.asset]:true}))}/>}<b className="lg-tile-no" aria-hidden="true">{n}</b>{!!t.mime?.startsWith('video/')&&<svg className="lg-tile-play" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="var(--lg-frost)"/><path d="M9.6 7.2l7.2 4.8-7.2 4.8z" fill="var(--lg-ink)"/></svg>}{look&&<span className="lg-tile-m" aria-hidden="true"><MarkArt look={look}/></span>}</span>
    <span className="lg-tile-t"><span className="lg-tile-n">{t.name||'Shot '+n}</span><span className="lg-tile-s">{state_words}</span>{hold&&<span className="lg-tile-h">On hold</span>}</span>
   </button>;
  };
  // A step as a sentence names it: a shot's still, draft or final by its number, any other step in the words the line map uses for it.
  const stepName=(stepId:string)=>{const its=stageIn(drawn,stepId),key=its&&isTileKey(its.key)?its.key:null,shot=key?drawn.tiles[key].find(t=>t.step_id===stepId):undefined,cell=rail.cells.find(c=>c.id===stepId);return shot&&key?'the '+KIND[key]+' of shot '+(number.get(shot.shot_id)||''):!cell?'':own(AFTER,cell.id)?AFTER[cell.id]:cell.id==='final'?'the full cut':cellLabel(cell);};
  // A delivered commercial opens nothing more, so no approval is said to open anything.
  const fig=figureWords(figures),next=delivered?'':nextWords(fig,{onScreen:sourceView?'':selectedId||'',waiting,name:stepName});
  // An amount is never parted from its unit at the end of a line.
  const bound=(text:string)=>text.replace(/(\d) ([A-Z][A-Z0-9_]{1,19})$/,'$1\u00a0$2');
  const sent=typeof delivery==='string'?plainText(delivery,160).trim():'',pairs=(list:[string,string][])=>list.map(([words,figure],i)=><Fragment key={words}><span className="lg-figs-p">{words} <b>{figure}</b>{i<list.length-1&&' ·'}</span>{i<list.length-1&&' '}</Fragment>);
  return <header className="lg-top">
   <nav className="lg-rail lg-glass lg-over-media lg-rail--bar" aria-label="Production stages">
    <div className="lg-rail-id">{idPart}<button type="button" className="lg-meterchip lg-rail-map" aria-label={openMap} onClick={()=>onMap(true)}><Glyph name="list"/><span className="lg-rail-map-w">All steps</span></button></div>
    <button type="button" className="lg-mobile-steps lg-only-phone" aria-label={openMap} aria-expanded={mapOpen} onClick={()=>onMap(true)}><Glyph name="list"/><span><b>All steps</b>{stage&&!sourceView&&<span> · {stage.label}</span>}</span><Glyph name="chevron" size={16}/></button>
    <div className="lg-stages">
     <div className="lg-segs" ref={segs} onScroll={e=>edges(e.currentTarget)}>{drawn.segments.map(seg)}</div>
     <div className={'lg-figs'+(fig.spend.length||fig.first.length||next||sent?'':' is-none')}>{fig.spend.length>0&&<span className="lg-figs-i">{pairs(fig.spend)}</span>}{fig.first.length>0&&<span className="lg-figs-i lg-figs-f">Passed first time: {pairs(fig.first)}</span>}{(next||sent)&&<span className="lg-figs-r">{next&&<span className="lg-figs-i lg-figs-n">{bound(next)}</span>}{sent&&<span className={'lg-figs-i lg-figs-d'+(/^(?:taken back · )?not delivered/i.test(sent)?' is-care':'')}>{sent}</span>}</span>}</div>
     {tileCount>0&&stage&&<div className="lg-tiles" ref={tiles} role="group" aria-label={stage.label+', shot by shot'} onScroll={e=>edges(e.currentTarget)}>{stageKey==='frames'?<>{tileRow.map((f,i)=>{const still=drawn.tiles.stills.find(t=>t.shot_id===f.shot_id);return <div className="lg-pair" key={f.shot_id}>{tile(f,i,'frames')}{still&&tile(still,i,'stills')}</div>;})}{onBoard&&<button type="button" className="lg-tile lg-pair-board" onClick={onBoard}><Glyph name="layers"/><span className="lg-tile-t"><span className="lg-tile-n">All frames</span><span className="lg-tile-s">3D beside each still</span></span></button>}</>:tileRow.map((t,i)=>tile(t,i))}</div>}
    </div>
    <div className="lg-rail-side">{side}</div>
   </nav>
   {map}
  </header>;
 }
 return <header className="lg-top">
  <nav className={'lg-rail lg-glass lg-over-media'+(long?' is-long':'')} aria-label="Production stages">
   <div className="lg-rail-id">{idPart}</div>
   <div className="lg-rail-line" ref={line}>
    {rail.lead.map(cell)}
    {rail.shots.length>0&&<><span className="lg-sep"/><div className="lg-lanes" aria-hidden="true"><span>Ref</span><span>Clip</span><span/></div>
    <div className="lg-shots" ref={strip}>{rail.shots.map((s,i)=><div className={'lg-shot'+(viewed(s.reference)||viewed(s.clip)?' is-viewed':'')} key={s.id} title={plainText(s.title,120)}>{pip(s.reference,i+1,'reference',true)}{pip(s.clip,i+1,'clip',true)}<span className="lg-shot-n">{i+1}</span></div>)}</div>
    {long&&<button type="button" className="lg-more" aria-label={rail.shots.length+' shots. Open the line map'} onClick={()=>onMap(true)}>{rail.shots.length} shots<Glyph name="next" size={14}/></button>}
    <button type="button" className={'lg-shotcell'+(shotCells.some(viewed)?' is-viewed':'')+(shotCells.some(onHold)?' is-held':'')} aria-label={'Shots: '+tally+' done'+(shotsWaiting?', '+shotsWaiting+' waiting on you':'')+(shotCells.some(onHold)?', '+shotCells.filter(onHold).length+' on hold':'')+'. Open the line map'} onClick={()=>onMap(true)}><span className="lg-shotcell-t"><Mark look={folded}/><b>{tally}</b></span><span className="lg-cell-l">Shots done</span></button></>}
    <span className="lg-sep"/>{rail.tail.map(cell)}{rail.other.map(cell)}
   </div>
   <div className="lg-rail-side">{side}</div>
   <button type="button" ref={whole} className="lg-rail-open" aria-label={openMap} onClick={()=>onMap(true)}/>
  </nav>
  {map}
 </header>;
}
