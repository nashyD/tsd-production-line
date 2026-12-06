'use client';
import type {Rail,RailCell} from '../../lib/production-line/gate';
import {Glyph,MarkArt,LOOK,shownLook,cellWords} from './stage-rail';

// Going through several waiting files of one kind, one after another: stills as a sweep, clips as a playlist. It is the review screen itself with a
// count and two arrows above the frame. Every file keeps its own decision bar, its own ticks and its own save. Nothing in this file sends a decision,
// sets a tick or moves the screen by itself, and no control anywhere decides more than one file.
// A shot card is gone through the same way: the cards that wait on him, one after another, each with its own bar.
export type FileKind='still'|'clip';
export type SweepKind=FileKind|'card';
export type Sweep={kind:SweepKind;ids:string[]};
export const sweepKind=(role:string):FileKind|null=>role==='reference'||role==='endcard'?'still':role==='clip'?'clip':null;
export const sweepNoun=(kind:SweepKind,count=1)=>kind+(count===1?'':'s');
// The steps of each kind that wait on him, in the order of the bar. cardOnly: steps that are his move for their card alone, with no file to decide.
export function sweepRuns(rail:Rail|null|undefined,cardOnly:readonly string[]=[]):Record<FileKind,string[]>{
 const runs:Record<FileKind,string[]>={still:[],clip:[]};
 for(const cell of rail?.cells||[]){const kind=sweepKind(cell.role);if(kind&&cell.whose_move==='owner'&&!cardOnly.includes(cell.id))runs[kind].push(cell.id);}
 return runs;
}
// A sweep starts on a waiting step when at least one other step of its kind waits too. Its list is fixed from then on, so the count holds still while he decides.
export function startSweep(rail:Rail|null|undefined,fromId:string|undefined,cardOnly:readonly string[]=[]):Sweep|null{
 const cell=rail?.cells.find(c=>c.id===fromId),kind=cell?sweepKind(cell.role):null;if(!kind||!fromId)return null;
 const ids=sweepRuns(rail,cardOnly)[kind];return ids.length>=2&&ids.includes(fromId)?{kind,ids}:null;
}
// The cards that wait on him, as a sweep of their own: the Reference steps they stand on, in the order of the bar.
export function startCardSweep(waiting:readonly string[],fromId:string|undefined):Sweep|null{return fromId&&waiting.length>=2&&waiting.includes(fromId)?{kind:'card',ids:[...waiting]}:null;}
// The next file of the sweep that still waits on him after the one on screen, going round once. Null when each has been decided.
export function sweepNext(sweep:Sweep,waiting:readonly string[],fromId:string):string|null{
 const at=sweep.ids.indexOf(fromId),round=at<0?sweep.ids:[...sweep.ids.slice(at+1),...sweep.ids.slice(0,at)];return round.find(id=>waiting.includes(id))||null;
}
export const sweepPlace=(sweep:Sweep,id:string)=>(sweep.ids.indexOf(id)+1)+' of '+sweep.ids.length;
export const sweepOffer=(kind:SweepKind,count:number)=>'Go through '+(count===2?'both':'all '+count)+' '+sweepNoun(kind,count);
type StripProps={sweep:Sweep;at:string;cells:readonly RailCell[];waiting:readonly string[];name:(id:string)=>string;onGo:(id:string)=>void;onLeave:()=>void};
export function SweepStrip({sweep,at,cells,waiting,name,onGo,onLeave}:StripProps){
 const index=sweep.ids.indexOf(at),total=sweep.ids.length,left=sweep.ids.filter(id=>waiting.includes(id)).length,one=sweepNoun(sweep.kind),title=one[0].toUpperCase()+one.slice(1),many=title+'s';
 const step=(by:number)=>{const to=sweep.ids[index+by];if(to)onGo(to);};
 return <nav className="lg-rv-sweep" aria-label={many+', one after another'}>
  <button type="button" className="lg-ibtn lg-ibtn--ring" disabled={index<=0} aria-label={'Previous '+one} onClick={()=>step(-1)}><Glyph name="next" size={20} className="lg-flip"/></button>
  <p className="lg-rv-sweepcount" role="status"><b>{title} {index+1} of {total}</b><span>{left>0?left+' left to decide':'Each one is decided'}</span></p>
  <ol className="lg-rv-sweeppips lg-only-desk">{sweep.ids.map((id,i)=>{const cell=cells.find(c=>c.id===id),card=sweep.kind==='card',look=card&&waiting.includes(id)?'waiting_on_you':cell?shownLook(cell):'locked';return <li key={id}><button type="button" className={'lg-mark '+LOOK[look].mark+(id===at?' is-viewed':'')} aria-label={title+' '+(i+1)+', '+name(id)+': '+(card?(waiting.includes(id)?'Card waiting on you':'Card decided'):cell?cellWords(cell):'Locked')} aria-current={id===at?'step':undefined} onClick={()=>onGo(id)}><MarkArt look={look}/></button></li>;})}</ol>
  <button type="button" className="lg-ibtn lg-ibtn--ring" disabled={index<0||index>=total-1} aria-label={'Next '+one} onClick={()=>step(1)}><Glyph name="next" size={20}/></button>
  <button type="button" className="lg-btn lg-btn--sm lg-btn--quiet" aria-label={'Leave the '+sweepNoun(sweep.kind,2)} onClick={onLeave}><span className="lg-btn-t"><span>Done</span></span></button>
 </nav>;
}
