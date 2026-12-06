'use client';
import {extrasOf,worstMean,fineGate,own,list,obj,amountWords,Glyph} from './context-strip';
import {readRules} from './shot-card';
import {optionSetAt,pendingOptionsAt} from '../../lib/production-line/rules';

// OPTIONS. A session may put up two stills for one shot at once, three where he allows it. The set reaches him whole: the lead is the version at the step
// and the others stand beside it. A lettered strip above the frame shows one at a time, and a tap on a letter sends nothing. One tap approves the one he is
// looking at: the button names its letter, and it is live only for the option that has been on screen long enough to be seen.
//
export type OptionMember={id:string;number:number;letter:string;current:boolean;figure:string|null;mime:string;asset_id:string};
// decidable: one member is the version at the step, so the others can be picked. cost: what the set cost, each job counted once. Null when a part of it is not known in HF.
export type Amount={amount_minor:number;scale:number};
export type OptionSet={set:string;members:OptionMember[];decidable:boolean;cost:Amount|null};
// An amount of HF, read as an exact whole number of a fixed scale, and a sum of such amounts at the finer scale. A part that is not known makes the sum not known.
const readHF=(raw:unknown):Amount|null=>{const a=obj(raw),amount=a.amount_minor,scale=a.scale;return a.unit==='HF'&&typeof amount==='number'&&Number.isSafeInteger(amount)&&amount>=0&&typeof scale==='number'&&Number.isInteger(scale)&&scale>=0&&scale<=6?{amount_minor:amount,scale}:null;};
function sum(parts:readonly (Amount|null)[]):Amount|null{
 if(!parts.length||parts.some(p=>!p))return null;const scale=Math.max(...parts.map(p=>p!.scale));let total=0;
 for(const p of parts){total+=p!.amount_minor*10**(scale-p!.scale);if(!Number.isSafeInteger(total))return null;}
 return {amount_minor:total,scale};
}
export const hf=(a:Amount|null):string|null=>a?amountWords({...a,unit:'HF'}):null;
type VersionLike={id:string;number:number;mime:string;asset_id:string};
const versionsAt=(line:unknown,stepId:string):VersionLike[]=>list(own(line,'versions')).flatMap((item):VersionLike[]=>{const v=obj(item);return v.node_id===stepId&&typeof v.id==='string'&&typeof v.number==='number'?[{id:v.id,number:v.number,mime:typeof v.mime==='string'?v.mime:'',asset_id:typeof v.asset_id==='string'?v.asset_id:''}]:[];}).sort((a,b)=>a.number-b.number);
// What a set of versions cost, with a job that made two of them counted once. Null as soon as one charge is not an exact amount of HF, so no sum hides a gap.
export function setCost(line:unknown,ids:readonly string[]):Amount|null{
 const jobs=new Map<string,Amount|null>();
 for(const id of ids){const x=extrasOf(line,id),charge=obj(x?.charge);if(!x)return null;jobs.set(x.job_id?x.provider+':'+x.job_id:'version:'+id,readHF(charge));}
 return jobs.size?sum([...jobs.values()]):null;
}
// The set the version on screen belongs to, or failing that the set of the version at the step. Letters follow the order the files arrived in, so a letter
// never moves when he picks another option. A version its session withdrew is no option.
export function optionSetOf(line:unknown,stepId:string|undefined,versionId?:string):OptionSet|null{
 if(!stepId)return null;const now=own(own(line,'current'),stepId),fine=fineGate(readRules(line).likeness?.min),standing=optionSetAt(line,stepId),set=extrasOf(line,versionId)?.option?.set||standing?.set;if(!set)return null;
 const members=versionsAt(line,stepId).filter(v=>{const x=extrasOf(line,v.id);return x?.option?.set===set&&!x.withdrawn&&x.beside!=='held_back';}).map((v,i):OptionMember=>({id:v.id,number:v.number,letter:String.fromCharCode(65+i),current:v.id===now,figure:worstMean(extrasOf(line,v.id)?.likeness||null,fine),mime:v.mime,asset_id:v.asset_id}));
 return members.length>=2?{set,members,decidable:standing?.set===set&&!!standing.lead&&members.some(m=>m.current),cost:setCost(line,members.map(m=>m.id))}:null;
}
// Options that are here beside the step while the session's lead has not arrived: versions placed as alternates, newer than whatever the step holds, in a set
// that the version at the step is no part of. They can be looked at. Nothing can be decided on them until the lead is in.
export function waitingOptions(line:unknown,stepId:string|undefined):VersionLike[]{
 if(!stepId)return [];const pending=pendingOptionsAt(line,stepId);return pending?versionsAt(line,stepId).filter(v=>pending.alternates.includes(v.id)):[];
}
export const waitingOptionsWords=(count:number,held=false)=>count+' option'+(count===1?' is':'s are')+' here beside this step. '+(held?'The session’s lead was held back by the saved likeness gate.':'The session’s lead has not arrived.');
// "Option B of 2", the tag beside the title, and "2 stills · 5.50 HF", the bar's line for the set.
export const optionTag=(set:OptionSet,id:string|undefined)=>{const at=set.members.find(m=>m.id===id);return at?'Option '+at.letter+' of '+set.members.length:'';};
export const setWords=(set:OptionSet)=>set.members.length+' stills'+(set.cost&&set.cost.amount_minor>0?' · '+hf(set.cost):'');
// After his approval: which option he approved, which stay on record, and what the ones he did not take cost when that is known.
export function approvedSetWords(line:unknown,set:OptionSet,approvedId:string,when:string):string{
 const at=set.members.find(m=>m.id===approvedId);if(!at)return '';const rest=set.members.filter(m=>m.id!==approvedId),kept=setCost(line,[approvedId]),all=set.cost;
 // What the others cost is the set less the one he approved. It is said only when both are known and a job is not shared between them.
 const jobKey=(id:string)=>{const x=extrasOf(line,id);return x?.job_id?x.provider+':'+x.job_id:'version:'+id;},jobs=new Set(rest.map(m=>jobKey(m.id))),shared=jobs.has(jobKey(approvedId)),other=!shared?setCost(line,rest.map(m=>m.id)):null;
 return 'You approved '+at.letter+(when?' · '+when:'')+' · '+rest.map(m=>m.letter).join(' and ')+(rest.length===1?' stays':' stay')+' on record'+(other&&other.amount_minor>0&&kept&&all?' · '+hf(other)+' not kept':'');
}
type StripProps={set:OptionSet;at:string|undefined;onGo:(id:string)=>void;side?:boolean;onSide?:(on:boolean)=>void};
// The strip above the frame. Each letter carries the panel figure the session reported for that still, when it reported one.
export function OptionsStrip({set,at,onGo,side=false,onSide}:StripProps){
 const index=set.members.findIndex(m=>m.id===at),step=(by:number)=>{const to=set.members[index+by];if(to)onGo(to.id);};
 return <nav className="lg-rv-options" aria-label={'Options, '+set.members.length+' stills for this shot'}>
  <button type="button" className="lg-ibtn lg-ibtn--ring lg-only-phone" disabled={index<=0} aria-label="Previous option" onClick={()=>step(-1)}><Glyph name="next" size={20} className="lg-flip"/></button>
  <div className="lg-rv-optionrow" role="tablist" aria-label="Which option is on screen">{set.members.map(m=><button type="button" key={m.id} role="tab" className={'lg-rv-option'+(m.id===at?' is-current':'')} aria-selected={m.id===at} aria-label={'Option '+m.letter+', version '+m.number+(m.figure?', likeness panel as the session reports '+m.figure:'')+(m.current?', the session’s lead':'')} onClick={()=>onGo(m.id)}><b>{m.letter}</b><span>{m.figure||'no panel'}</span></button>)}</div>
  <button type="button" className="lg-ibtn lg-ibtn--ring lg-only-phone" disabled={index<0||index>=set.members.length-1} aria-label="Next option" onClick={()=>step(1)}><Glyph name="next" size={20}/></button>
  <p className="lg-rv-optionsaid" role="status">{index>=0?'Option '+set.members[index].letter+' of '+set.members.length:set.members.length+' options'}<span className="lg-only-desk"> · a tap on a letter sends nothing</span></p>
  {onSide&&<button type="button" className="lg-btn lg-btn--sm lg-btn--quiet lg-only-desk" aria-pressed={side} onClick={()=>onSide(!side)}><Glyph name="layers"/><span className="lg-btn-t"><span>{side?'One at a time':'Side by side'}</span></span></button>}
 </nav>;
}
// A swipe across the frame moves to the neighbouring option. It sends nothing, like a tap on a letter.
export function swipeTo(set:OptionSet,at:string|undefined,dx:number):string|null{
 if(Math.abs(dx)<56)return null;const index=set.members.findIndex(m=>m.id===at),to=set.members[index+(dx<0?1:-1)];return index>=0&&to?to.id:null;
}
