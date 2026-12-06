'use client';
// SIDE BY SIDE. Two stills at once, so a break in wardrobe, set, props or light between neighbouring shots shows before it is carried into
// the clips. It opens on this shot beside the shot before it in edit order; the arrows step through every pair of neighbours (1→2, 2→3...), a picker sets
// either side to any shot or any earlier version, and the strip along the foot puts any shot's current still on the side he picked. Zoom and pan move both
// sides together over the same part of each picture, whatever their shapes. When the two have the same shape, flicker swaps them in place and wipe slides one
// over the other. On a phone the two stack. A request for changes made here is the page's own review action on that side's version, with what he was
// looking at beside it said in the note. Everything else here only reads what the page already holds.
import {useEffect,useLayoutEffect,useRef,useState,type PointerEvent as ReactPointerEvent} from 'react';
import {createPortal} from 'react-dom';
import {Columns2,ChevronLeft,ChevronRight,Minus,Plus,X,MessageSquare} from 'lucide-react';
import {comparePairs,pairIndex,stepPair,versionOf,sideWords,sameAspect,compareRequest,type CompareShot,type Side} from '../../lib/production-line/compare';
import './still-viewer.css';
import './still-compare.css';

// The control beside Full screen on a still. Like it, it never reaches the picture under it, so a tap on it never places a pin.
export function CompareButton({onOpen}:{onOpen:()=>void}){
 return <button type="button" className="tsd-sv-open tsd-cmp-open" aria-label="Compare side by side" title="Compare side by side" onClick={e=>{e.stopPropagation();onOpen();}} onPointerDown={e=>e.stopPropagation()}><Columns2 size={18} aria-hidden="true"/></button>;
}

type View={s:number;cx:number;cy:number};
type Size={w:number;h:number};
export type ComparePin={x:number;y:number;n:number;text:string};
type Mode='side'|'flicker'|'wipe';
const clampTo=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
const MOST=8,FIT:View={s:1,cx:.5,cy:.5};
const STATE:Record<string,string>={approved:'Approved',review:'Waiting on you',blocked:'Sent back',changes_requested:'Sent back',upload_needed:'With the session',ready:'Not made',locked:'Locked',skipped:'Not reviewed here'};
const same=(a:Side,b:Side)=>a.step_id===b.step_id&&a.version_id===b.version_id;

// Where one picture sits in its pane: fit to the pane, then zoomed by s about the image point (cx, cy), which is kept inside the picture so no pane shows
// past an edge. Each pane works this out for its own shape, so the same part of each picture is under the centre of both.
function placed(view:View,size:Size|null,box:Size){
 if(!size||!box.w||!box.h)return null;const fit=Math.min(box.w/size.w,box.h/size.h),fw=size.w*fit,fh=size.h*fit,s=view.s;
 const hx=Math.min(.5,box.w/(2*fw*s)),hy=Math.min(.5,box.h/(2*fh*s)),cx=clampTo(view.cx,hx,1-hx),cy=clampTo(view.cy,hy,1-hy);
 return {fw,fh,s,cx,cy,tx:(.5-cx)*fw*s,ty:(.5-cy)*fh*s};
}

export default function StillCompare({shots,start,pins,send,blocked,mustFix,onClose}:{shots:CompareShot[];start:[Side,Side];pins:(versionId:string)=>ComparePin[];send:(payload:Record<string,unknown>,success:string)=>Promise<unknown>;blocked:boolean;mustFix:boolean;onClose:()=>void}){
 const root=useRef<HTMLDivElement|null>(null),closer=useRef<HTMLButtonElement|null>(null),areas=[useRef<HTMLDivElement|null>(null),useRef<HTMLDivElement|null>(null)];
 const [sides,setSides]=useState<[Side,Side]>(start),[active,setActive]=useState<0|1>(1),[mode,setMode]=useState<Mode>('side'),[view,setView]=useState<View>(FIT);
 const [sizes,setSizes]=useState<[Size|null,Size|null]>([null,null]),[boxes,setBoxes]=useState<[Size,Size]>([{w:0,h:0},{w:0,h:0}]),[showB,setShowB]=useState(true),[wipe,setWipe]=useState(50);
 const [note,setNote]=useState<{side:0|1;spot:{x:number;y:number}|null;text:string}|null>(null),[said,setSaid]=useState(''),[sending,setSending]=useState(false);
 const pointers=useRef(new Map<number,{x:number;y:number;type:string}>()),gesture=useRef<{pane:0|1;kind:'pan'|'pinch';from:{x:number;y:number};at:View;dist:number;moved:boolean;started:number;anchor:{x:number;y:number}}|null>(null),lastTap=useRef<{t:number;x:number;y:number}|null>(null);
 const latest=useRef({view,sizes,boxes,mode,note,sides});const closing=useRef(onClose);
 useLayoutEffect(()=>{latest.current={view,sizes,boxes,mode,note,sides};closing.current=onClose;});
 const found=[versionOf(shots,sides[0]),versionOf(shots,sides[1])],pairs=comparePairs(shots),at=pairIndex(pairs,sides[0],sides[1]);
 const alike=sameAspect(sizes[0],sizes[1]),shownMode:Mode=alike?mode:'side';
 // The pane a gesture moves the pictures by: in flicker and wipe the one shared pane; side by side the pane under the finger.
 const paneOf=(pane:0|1):0|1=>latest.current.mode!=='side'&&sameAspect(latest.current.sizes[0],latest.current.sizes[1])?0:pane;
 const apply=(v:View)=>{const next={s:clampTo(v.s,1,MOST),cx:clampTo(v.cx,0,1),cy:clampTo(v.cy,0,1)};latest.current={...latest.current,view:next};setView(next);};
 // The image point under a point on the screen, in the pane it is over, as that pane draws its picture now.
 const pointIn=(pane:0|1,x:number,y:number,v:View=latest.current.view)=>{const area=areas[pane].current;if(!area)return null;const r=area.getBoundingClientRect(),size=latest.current.sizes[pane],p=placed(v,size,{w:r.width,h:r.height});if(!p)return null;return {px:(x-r.left-r.width/2),py:(y-r.top-r.height/2),fw:p.fw,fh:p.fh,ix:p.cx+(x-r.left-r.width/2)/(p.fw*p.s),iy:p.cy+(y-r.top-r.height/2)/(p.fh*p.s)};};
 const zoomAbout=(pane:0|1,s:number,x?:number,y?:number)=>{const v=latest.current.view,area=areas[pane].current;if(!area)return;const r=area.getBoundingClientRect(),q=pointIn(pane,x??r.left+r.width/2,y??r.top+r.height/2,v);if(!q){apply({...v,s});return;}const n=clampTo(s,1,MOST);apply({s:n,cx:q.ix-q.px/(q.fw*n),cy:q.iy-q.py/(q.fh*n)});};
 const go=(by:-1|1)=>{const next=stepPair(shots,latest.current.sides[0],latest.current.sides[1],by);if(next){setSides(next);setNote(null);setSaid('');}};

 // Open: the screen itself where the browser allows it; nothing behind it scrolls; Close has the focus. Closed: everything as it was.
 useEffect(()=>{
  const el=root.current,before=document.activeElement as HTMLElement|null,overflow=document.documentElement.style.overflow;let full=false;
  document.documentElement.style.overflow='hidden';closer.current?.focus();
  const changed=()=>{if(document.fullscreenElement===el)full=true;else if(full){full=false;closing.current();}};
  document.addEventListener('fullscreenchange',changed);
  if(el&&document.fullscreenEnabled&&typeof el.requestFullscreen==='function')el.requestFullscreen({navigationUI:'hide'}).catch(()=>{/* A covered page is the same view. */});
  return()=>{document.removeEventListener('fullscreenchange',changed);document.documentElement.style.overflow=overflow;if(document.fullscreenElement===el)document.exitFullscreen().catch(()=>{});before?.focus?.();};
 },[]);
 useEffect(()=>{
  const seen=new ResizeObserver(()=>setBoxes([0,1].map(i=>{const a=areas[i].current;return a?{w:a.clientWidth,h:a.clientHeight}:{w:0,h:0};}) as [Size,Size]));
  for(const a of areas)if(a.current)seen.observe(a.current);
  const wheel=(pane:0|1)=>(e:WheelEvent)=>{e.preventDefault();zoomAbout(paneOf(pane),latest.current.view.s*Math.exp(-e.deltaY*(e.ctrlKey?0.01:0.002)),e.clientX,e.clientY);};
  const handlers=[wheel(0),wheel(1)];areas.forEach((a,i)=>a.current?.addEventListener('wheel',handlers[i],{passive:false}));
  return()=>{seen.disconnect();areas.forEach((a,i)=>a.current?.removeEventListener('wheel',handlers[i]));};
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[shownMode]);
 // Flicker swaps the two about twice a second. With reduced motion asked for, it swaps on a tap instead.
 const still=typeof window!=='undefined'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 useEffect(()=>{if(shownMode!=='flicker'||still)return;const timer=setInterval(()=>setShowB(b=>!b),500);return()=>clearInterval(timer);},[shownMode,still]);
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   const target=e.target as HTMLElement|null,typing=!!target&&(target.tagName==='INPUT'||target.tagName==='TEXTAREA'||target.tagName==='SELECT');
   if(e.key==='Escape'){e.preventDefault();if(latest.current.note){setNote(null);return;}closing.current();return;}
   if(typing)return;
   if(e.key==='ArrowLeft'){e.preventDefault();go(-1);return;}if(e.key==='ArrowRight'){e.preventDefault();go(1);return;}
   if(e.key==='+'||e.key==='='){e.preventDefault();zoomAbout(0,latest.current.view.s*1.5);return;}if(e.key==='-'||e.key==='_'){e.preventDefault();zoomAbout(0,latest.current.view.s/1.5);return;}if(e.key==='0'){e.preventDefault();apply(FIT);return;}
   if(e.key==='Tab'&&root.current){const items=[...root.current.querySelectorAll<HTMLElement>('button:not([disabled]),select:not([disabled]),input:not([disabled])')];if(!items.length)return;const first=items[0],last=items[items.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}
  };
  window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[shots]);

 // One finger or the mouse moves a zoomed pair; two fingers pinch; a double tap zooms in there or back to fit; a sideways swipe at fit steps to the next pair.
 // In a note he is placing, a tap on that side's picture puts the pin there.
 const begin=(pane:0|1,now:number)=>{const list=[...pointers.current.values()],v=latest.current.view;
  if(list.length>=2){const [a,b]=list,mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},q=pointIn(pane,mid.x,mid.y,v);gesture.current={pane,kind:'pinch',from:mid,at:v,dist:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)),moved:true,started:now,anchor:q?{x:q.ix,y:q.iy}:{x:v.cx,y:v.cy}};}
  else if(list.length===1)gesture.current={pane,kind:'pan',from:{x:list[0].x,y:list[0].y},at:v,dist:1,moved:false,started:now,anchor:{x:v.cx,y:v.cy}};
  else gesture.current=null;};
 const down=(pane:0|1)=>(e:ReactPointerEvent<HTMLDivElement>)=>{if(e.button!==0&&e.pointerType==='mouse')return;try{e.currentTarget.setPointerCapture(e.pointerId);}catch{/* The gesture works without capture. */}pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY,type:e.pointerType});begin(paneOf(pane),e.timeStamp);};
 const move=(e:ReactPointerEvent<HTMLDivElement>)=>{
  if(!pointers.current.has(e.pointerId))return;pointers.current.set(e.pointerId,{x:e.clientX,y:e.clientY,type:e.pointerType});const g=gesture.current;if(!g)return;
  if(g.kind==='pan'){const dx=e.clientX-g.from.x,dy=e.clientY-g.from.y;if(Math.hypot(dx,dy)>8)g.moved=true;if(g.at.s>1){const area=areas[g.pane].current;if(!area)return;const p=placed(g.at,latest.current.sizes[g.pane],{w:area.clientWidth,h:area.clientHeight});if(p)apply({s:g.at.s,cx:p.cx-dx/(p.fw*p.s),cy:p.cy-dy/(p.fh*p.s)});}return;}
  const [a,b]=[...pointers.current.values()];if(!a||!b)return;const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2},s=clampTo(g.at.s*Math.hypot(a.x-b.x,a.y-b.y)/g.dist,1,MOST),area=areas[g.pane].current;if(!area)return;
  const r=area.getBoundingClientRect(),p=placed({...g.at,s},latest.current.sizes[g.pane],{w:r.width,h:r.height});if(!p)return;apply({s,cx:g.anchor.x-(mid.x-r.left-r.width/2)/(p.fw*s),cy:g.anchor.y-(mid.y-r.top-r.height/2)/(p.fh*s)});
 };
 const up=(pane:0|1)=>(e:ReactPointerEvent<HTMLDivElement>)=>{
  const g=gesture.current,was=pointers.current.get(e.pointerId);pointers.current.delete(e.pointerId);
  if(g?.kind==='pan'&&was){
   const dx=e.clientX-g.from.x,dy=e.clientY-g.from.y,quick=e.timeStamp-g.started<600;
   if(g.at.s<=1.01&&quick&&Math.abs(dx)>60&&Math.abs(dy)<45){go(dx<0?1:-1);begin(pane,e.timeStamp);return;}
   if(!g.moved&&e.timeStamp-g.started<350){
    const n=latest.current.note,mine=paneOf(pane);
    if(n&&n.side===mine&&latest.current.mode==='side'){const q=pointIn(mine,e.clientX,e.clientY);if(q&&q.ix>=0&&q.ix<=1&&q.iy>=0&&q.iy<=1)setNote({...n,spot:{x:Math.round(q.ix*1000)/1000,y:Math.round(q.iy*1000)/1000}});begin(pane,e.timeStamp);return;}
    if(was.type!=='mouse'){const now=e.timeStamp,last=lastTap.current;if(last&&now-last.t<320&&Math.hypot(last.x-e.clientX,last.y-e.clientY)<30){lastTap.current=null;zoomAbout(mine,latest.current.view.s>1.05?1:2.5,e.clientX,e.clientY);}else lastTap.current={t:now,x:e.clientX,y:e.clientY};}
    else setActive(mine);
   }
  }
  begin(pane,e.timeStamp);
 };

 const loaded=(i:0|1)=>(e:React.SyntheticEvent<HTMLImageElement>)=>{const img=e.currentTarget,size={w:img.naturalWidth,h:img.naturalHeight};setSizes(was=>{const next:[Size|null,Size|null]=[...was] as [Size|null,Size|null];next[i]=size;return next;});};
 const pick=(i:0|1,value:string)=>{const [step_id,version_id]=value.split('|');if(!step_id||!version_id)return;setSides(was=>{const next:[Side,Side]=[...was] as [Side,Side];next[i]={step_id,version_id};return next;});setSizes(was=>{const next:[Size|null,Size|null]=[...was] as [Size|null,Size|null];next[i]=null;return next;});setActive(i);if(note?.side===i)setNote(null);};
 async function sendNote(){
  if(!note||!note.text.trim()||sending)return;const mine=sides[note.side],other=sides[note.side===0?1:0],payload=compareRequest(shots,mine,other,note.text,note.spot,mustFix);if(!payload)return;
  const shot=versionOf(shots,mine)?.shot;setSending(true);const out=await send(payload,'Changes requested on Shot '+(shot?.number??'')+'. Dependent work remains locked.');setSending(false);
  if(out){setNote(null);setSaid('Sent: changes requested on Shot '+(shot?.number??'')+', with the comparison in the note.');}
 };

 const percent=Math.round(view.s*100),zoomed=view.s>1.01,label=at>=0?'Shot '+found[0]!.shot.number+' → Shot '+found[1]!.shot.number:'Your own pair';
 const pane=(i:0|1)=>{
  const f=found[i],p=f?placed(view,sizes[i],boxes[i]):null,mine=f?pins(f.version.version_id):[],composing=note?.side===i,can=!!f?.version.current&&!blocked;
  return <section key={i} className={'tsd-cmp-pane'+(active===i?' is-active':'')} aria-label={(i===0?'Left':'Right')+': '+sideWords(shots,sides[i])}>
   <div className="tsd-cmp-head">
    <select aria-label={(i===0?'Left':'Right')+' still'} value={sides[i].step_id+'|'+sides[i].version_id} onChange={e=>pick(i,e.currentTarget.value)}>
     {shots.filter(shot=>shot.versions.length).map(shot=><optgroup key={shot.step_id} label={'Shot '+shot.number+' · '+shot.title}>{[...shot.versions].reverse().map(v=><option key={v.version_id} value={shot.step_id+'|'+v.version_id}>{'Shot '+shot.number+' v'+v.number+(v.current?' · current':v.beside==='held_back'?' · held back':v.beside==='alternate'?' · option':' · earlier')}</option>)}</optgroup>)}
    </select>
    {f&&<span className={'tsd-cmp-state is-'+f.shot.state}>{f.version.current?STATE[f.shot.state]||f.shot.state:'Earlier version'}</span>}
    {f?.version.current&&shownMode==='side'&&<button type="button" className="tsd-sv-btn tsd-cmp-ask" disabled={!can||sending} aria-pressed={composing} onClick={()=>{setNote(composing?null:{side:i,spot:null,text:''});setSaid('');setActive(i);}}><MessageSquare size={15} aria-hidden="true"/><span>{composing?'Cancel':'Request changes'}</span></button>}
   </div>
   <div ref={areas[i]} className={'tsd-cmp-area'+(zoomed?' is-zoomed':'')+(composing?' is-pinning':'')} onPointerDown={down(i)} onPointerMove={move} onPointerUp={up(i)} onPointerCancel={up(i)} onDoubleClick={e=>{if(!composing)zoomAbout(i,view.s>1.05?1:2.5,e.clientX,e.clientY);}}>
    {f&&<div className="tsd-sv-stage" style={p?{width:p.fw,height:p.fh,transform:`translate(-50%,-50%) translate(${p.tx}px,${p.ty}px) scale(${p.s})`,['--tsd-sv-inv' as string]:String(1/p.s)}:{width:0,height:0}}>
     {/* Private media stays on the authenticated Site route: the exact stored version on this side. */}
     {/* eslint-disable-next-line @next/next/no-img-element */}
     <img src={f.version.url} alt={sideWords(shots,sides[i])} draggable={false} onLoad={loaded(i)}/>
     {p&&mine.map(pin=><span key={'n'+pin.n} className={'tsd-sv-pin'+(pin.y<.06?' is-below':'')} style={{left:pin.x*100+'%',top:pin.y*100+'%'}} title={pin.text} aria-label={'Pin '+pin.n+': '+pin.text}><span>{pin.n}</span></span>)}
     {p&&composing&&note?.spot&&<span className="tsd-sv-pin is-new" style={{left:note.spot.x*100+'%',top:note.spot.y*100+'%'}} aria-label="Your new pin"><span>{mine.length+1}</span></span>}
    </div>}
    {!f&&<p className="tsd-sv-state">This still is not stored here.</p>}
   </div>
   {composing&&<form className="tsd-cmp-note" onSubmit={e=>{e.preventDefault();void sendNote();}}>
    <p className="tsd-cmp-hint">{note?.spot?'Pinned. Say what should change.':'Tap this picture where it should change, or just write.'} {sides[i===0?1:0]&&'The note says what it was seen beside.'}</p>
    <input aria-label="What should change" value={note?.text||''} maxLength={1900} autoComplete="off" placeholder="What should change?" onChange={e=>{const text=e.currentTarget.value;setNote(was=>was?{...was,text}:was);}}/>
    <button type="submit" className="tsd-sv-btn tsd-sv-close" disabled={!note?.text.trim()||sending||blocked}>{sending?'Sending…':'Send'}</button>
   </form>}
  </section>;
 };
 const overlay=()=>{
  const p=placed(view,sizes[0],boxes[0]),f0=found[0],f1=found[1];
  return <section className="tsd-cmp-pane is-active tsd-cmp-one" aria-label={(shownMode==='flicker'?'Flicker: ':'Wipe: ')+sideWords(shots,sides[0])+' and '+sideWords(shots,sides[1])}>
   <div className="tsd-cmp-head"><span className="tsd-cmp-pairname">{shownMode==='flicker'?(showB?'Right · ':'Left · ')+sideWords(shots,sides[showB?1:0]):'Left of the line: '+sideWords(shots,sides[0])+' · right of it: '+sideWords(shots,sides[1])}</span>
    {shownMode==='flicker'&&still&&<button type="button" className="tsd-sv-btn" onClick={()=>setShowB(b=>!b)}>Swap</button>}</div>
   <div ref={areas[0]} className={'tsd-cmp-area'+(zoomed?' is-zoomed':'')} onPointerDown={down(0)} onPointerMove={move} onPointerUp={up(0)} onPointerCancel={up(0)} onDoubleClick={e=>zoomAbout(0,view.s>1.05?1:2.5,e.clientX,e.clientY)}>
    {f0&&f1&&<div className="tsd-sv-stage" style={p?{width:p.fw,height:p.fh,transform:`translate(-50%,-50%) translate(${p.tx}px,${p.ty}px) scale(${p.s})`}:{width:0,height:0}}>
     {/* eslint-disable-next-line @next/next/no-img-element */}
     <img src={f0.version.url} alt={sideWords(shots,sides[0])} draggable={false}/>
     {/* eslint-disable-next-line @next/next/no-img-element */}
     <img className="tsd-cmp-top" src={f1.version.url} alt={sideWords(shots,sides[1])} draggable={false} style={shownMode==='flicker'?{opacity:showB?1:0}:{clipPath:`inset(0 0 0 ${wipe}%)`}}/>
     {shownMode==='wipe'&&<span className="tsd-cmp-seam" style={{left:wipe+'%'}} aria-hidden="true"/>}
    </div>}
   </div>
   {shownMode==='wipe'&&<label className="tsd-cmp-wipe"><span>Wipe</span><input type="range" min={0} max={100} value={wipe} aria-label="Where the right still begins" onChange={e=>setWipe(Number(e.currentTarget.value))}/></label>}
  </section>;
 };
 const strip=shots.filter(shot=>shot.current);
 const body=<div ref={root} className="tsd-sv tsd-cmp" role="dialog" aria-modal="true" aria-label="Compare stills side by side">
  <div className="tsd-sv-bar tsd-cmp-bar">
   <div className="tsd-cmp-nav">
    <button type="button" className="tsd-sv-btn" aria-label="Previous pair" title="Previous pair" disabled={!stepPair(shots,sides[0],sides[1],-1)} onClick={()=>go(-1)}><ChevronLeft size={16} aria-hidden="true"/></button>
    <p className="tsd-sv-name" aria-live="polite">{label}</p>
    <button type="button" className="tsd-sv-btn" aria-label="Next pair" title="Next pair" disabled={!stepPair(shots,sides[0],sides[1],1)} onClick={()=>go(1)}><ChevronRight size={16} aria-hidden="true"/></button>
   </div>
   <div className="tsd-sv-tools tsd-cmp-modes" role="group" aria-label="How the two are shown">
    {(['side','flicker','wipe'] as Mode[]).map(m=><button key={m} type="button" className={'tsd-sv-btn'+(shownMode===m?' is-on':'')} aria-pressed={shownMode===m} disabled={m!=='side'&&!alike} title={m!=='side'&&!alike?'Offered when the two stills have the same shape':undefined} onClick={()=>{setMode(m);setNote(null);}}>{m==='side'?'Side by side':m==='flicker'?'Flicker':'Wipe'}</button>)}
   </div>
   <div className="tsd-sv-tools">
    <button type="button" className="tsd-sv-btn tsd-cmp-step" aria-label="Zoom out" disabled={!zoomed} onClick={()=>zoomAbout(0,view.s/1.5)}><Minus size={16} aria-hidden="true"/></button>
    <button type="button" className="tsd-sv-btn tsd-sv-pct" aria-label={zoomed?'Fit both, now '+percent+'%':'Fit both'} onClick={()=>apply(FIT)}>{zoomed?percent+'%':'Fit'}</button>
    <button type="button" className="tsd-sv-btn tsd-cmp-step" aria-label="Zoom in" disabled={view.s>=MOST-.01} onClick={()=>zoomAbout(0,view.s*1.5)}><Plus size={16} aria-hidden="true"/></button>
    <button ref={closer} type="button" className="tsd-sv-btn tsd-sv-close" aria-label="Close compare" onClick={()=>onClose()}><X size={16} aria-hidden="true"/><span>Close</span></button>
   </div>
  </div>
  <div className={'tsd-cmp-panes is-'+shownMode}>{shownMode==='side'?<>{pane(0)}{pane(1)}</>:overlay()}</div>
  {said&&<p className="tsd-cmp-said" role="status">{said}</p>}
  <nav className="tsd-cmp-strip" aria-label="Every shot's current still">
   {strip.map(shot=>{const on=sides.findIndex(side=>same(side,{step_id:shot.step_id,version_id:shot.current!.version_id}));return <button key={shot.step_id} type="button" className={'tsd-cmp-thumb is-'+shot.state+(on>=0?' is-shown':'')} aria-pressed={on>=0} aria-label={'Shot '+shot.number+' · '+shot.title+' · '+(STATE[shot.state]||shot.state)+' · put it on the '+(active===0?'left':'right')} onClick={()=>pick(active,shot.step_id+'|'+shot.current!.version_id)}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={shot.current!.url} alt="" loading="lazy" draggable={false}/><span>{shot.number}</span></button>;})}
  </nav>
  <p className="tsd-sv-hint"><span className="tsd-cmp-wide">Arrows step through neighbouring shots. Zoom and drag move both. Tap a picture, then a shot below, to change that side. Esc closes.</span><span className="tsd-cmp-narrow">Swipe for the next pair. Pinch zooms both.</span></p>
 </div>;
 return typeof document==='undefined'?null:createPortal(body,document.body);
}
